using System.Text.Json;
using Harness.Contracts;
using Harness.Data;
using Harness.Models;
using Microsoft.EntityFrameworkCore;

namespace Harness.Services;

public record ToolView(string Name, string Arguments, string Status, IReadOnlyList<SourceLink> Sources,
    IReadOnlyList<string> Drafts, IReadOnlyList<MailService.MailItem> Mails);

public record MessageView(
    int Id,
    string Role,
    string Content,
    string Thinking,
    bool Complete,
    bool Truncated,
    IReadOnlyList<ToolView> Tools,
    IReadOnlyList<AttachmentRef> Attachments,
    string Model);

// ProjectId moves the chat into a project; 0 takes it out again.
public record ConversationUpdate(bool? Pinned, bool? Archived, string? Title, int? ProjectId = null);

public record ConversationCreate(int? ProjectId);

// A chat where something was said that matches a search, with the words around it.
public record ConversationHit(int ConversationId, string Title, string Snippet);

public class ConversationService(ChatDb db)
{
    // Pinned conversations first, then newest. Archived ones are listed only on request.
    public Task<List<Conversation>> ListAsync(bool archived, CancellationToken ct) =>
        db.Conversations.AsNoTracking().Where(c => c.Archived == archived)
            .OrderByDescending(c => c.Pinned).ThenByDescending(c => c.UpdatedAt).ThenByDescending(c => c.Id)
            .ToListAsync(ct);

    // Chats, archived ones too, where the text was written by either side; the newest message in each decides
    // the order and the excerpt. Compared here rather than in SQLite, whose LIKE only ignores case for a-z.
    public async Task<List<ConversationHit>> SearchAsync(string query, int limit, CancellationToken ct)
    {
        var wanted = query.Trim();
        var hits = new List<ConversationHit>();
        if (wanted.Length < 2)
            return hits;
        var seen = new HashSet<int>();
        var messages = db.Messages.AsNoTracking().OrderByDescending(m => m.Id)
            .Join(db.Conversations, m => m.ConversationId, c => c.Id, (m, c) => new { c.Id, c.Title, m.Content })
            .AsAsyncEnumerable();
        await foreach (var message in messages.WithCancellation(ct))
        {
            if (seen.Contains(message.Id))
                continue;
            var at = message.Content.IndexOf(wanted, StringComparison.OrdinalIgnoreCase);
            if (at < 0)
                continue;
            seen.Add(message.Id);
            hits.Add(new ConversationHit(message.Id, message.Title, Snippet(message.Content, at, wanted.Length)));
            if (hits.Count >= limit)
                break;
        }

        return hits;
    }

    private static string Snippet(string text, int at, int length)
    {
        var start = Math.Max(0, at - 50);
        var end = Math.Min(text.Length, at + length + 90);
        // Never cut an emoji in half.
        if (start > 0 && char.IsLowSurrogate(text[start]))
            start--;
        if (end < text.Length && char.IsLowSurrogate(text[end]))
            end++;
        var words = string.Join(' ', text[start..end].Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        return (start > 0 ? "…" : "") + words + (end < text.Length ? "…" : "");
    }

    public async Task<Conversation> CreateAsync(CancellationToken ct, int? projectId = null)
    {
        if (projectId is { } project && !await db.Projects.AnyAsync(p => p.Id == project, ct))
            throw new KeyNotFoundException();
        var conversation = new Conversation { Title = "New conversation", ProjectId = projectId };
        db.Conversations.Add(conversation);
        await db.SaveChangesAsync(ct);
        return conversation;
    }

    public async Task<Conversation?> UpdateAsync(int id, ConversationUpdate update, CancellationToken ct)
    {
        var conversation = await db.Conversations.FindAsync([id], ct);
        if (conversation is null)
            return null;

        if (update.Pinned is { } pinned)
            conversation.Pinned = pinned;
        if (update.Archived is { } archived)
        {
            conversation.Archived = archived;
            // Archiving takes a conversation out of the pinned list.
            if (archived)
                conversation.Pinned = false;
        }

        if (update.ProjectId is 0)
            conversation.ProjectId = null;
        else if (update.ProjectId is { } project)
            conversation.ProjectId = await db.Projects.AnyAsync(p => p.Id == project, ct)
                ? project
                : throw new KeyNotFoundException();

        if (!string.IsNullOrWhiteSpace(update.Title))
            conversation.Title = update.Title.Trim()[..Math.Min(update.Title.Trim().Length, 60)];
        await db.SaveChangesAsync(ct);
        return conversation;
    }

    // The user has seen the chat; its replies so far are no longer unread.
    public async Task<bool> MarkReadAsync(int id, CancellationToken ct) =>
        await db.Conversations.Where(c => c.Id == id)
            .ExecuteUpdateAsync(s => s.SetProperty(c => c.ReadAt, DateTime.UtcNow), ct) > 0;

    public async Task<bool> DeleteAsync(int id, CancellationToken ct)
    {
        // SQLite foreign keys cascade to messages and saved tool evidence.
        return await db.Conversations.Where(c => c.Id == id).ExecuteDeleteAsync(ct) > 0;
    }

    // The newest answer in a chat, for notifications and Siri.
    public static async Task<string> LatestReplyAsync(ChatDb db, int conversationId, CancellationToken ct) =>
        await db.Messages.AsNoTracking().Where(m => m.ConversationId == conversationId && m.Role == "assistant")
            .OrderByDescending(m => m.Id).Select(m => m.Content).FirstOrDefaultAsync(ct) ?? "";

    // Messages with the saved tool steps of each turn attached to its assistant reply.
    public async Task<List<MessageView>> GetMessagesAsync(int id, CancellationToken ct)
    {
        var messages = await db.Messages.AsNoTracking().Where(m => m.ConversationId == id)
            .OrderBy(m => m.Id).ToListAsync(ct);
        var evidence = (await db.ToolEvidence.AsNoTracking().Where(e => e.ConversationId == id)
                .OrderBy(e => e.Id).ToListAsync(ct))
            .ToLookup(e => e.UserMessageId);
        var views = new List<MessageView>();
        int? turn = null;
        foreach (var message in messages)
        {
            IReadOnlyList<ToolView> steps = [];
            if (message.Role == "user")
                turn = message.Id;
            else if (turn is { } userMessageId)
            {
                steps = evidence[userMessageId].Select(e => new ToolView(e.ToolName, e.Arguments,
                    ToolStatus.FromContent(e.Excerpt), Sources(e.SourcesJson), MailService.DraftsIn(e.Excerpt),
                    MailService.MessagesIn(e.Excerpt))).ToList();
                turn = null;
            }

            views.Add(new MessageView(message.Id, message.Role, message.Content, message.Thinking, message.Complete,
                message.Truncated, steps, ChatService.AttachmentsOf(message.AttachmentsJson), message.Model));
        }

        return views;
    }

    private static IReadOnlyList<SourceLink> Sources(string json)
    {
        try
        {
            return JsonSerializer.Deserialize<List<SourceLink>>(json) ?? [];
        }
        catch (JsonException)
        {
            return [];
        }
    }
}
