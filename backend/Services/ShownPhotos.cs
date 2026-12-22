using Harness.Data;
using Harness.Models;
using Microsoft.EntityFrameworkCore;

namespace Harness.Services;

// Remembers which photo addresses the tools returned, per profile, so the chat loads those and no others.
public static class ShownPhotos
{
    private const int MaxLength = 2000;

    // The same address in one spelling, or null when it is not a web address.
    private static string? Normalize(string url) =>
        url.Length <= MaxLength && Uri.TryCreate(url, UriKind.Absolute, out var uri) && uri.Scheme is "http" or "https"
            ? uri.AbsoluteUri
            : null;

    // Added to the context; the caller saves it together with the tool's evidence.
    public static async Task RememberAsync(ChatDb db, IReadOnlyList<string> urls, CancellationToken ct)
    {
        var wanted = urls.Select(Normalize).OfType<string>().Distinct().ToList();
        if (wanted.Count == 0)
            return;

        var known = await db.ShownPhotos.Where(p => wanted.Contains(p.Url)).Select(p => p.Url).ToListAsync(ct);
        db.ShownPhotos.AddRange(wanted.Except(known).Select(url => new ShownPhoto { Url = url }));
    }

    public static async Task<bool> AllowsAsync(ChatDb db, string url, CancellationToken ct) =>
        Normalize(url) is { } address && await db.ShownPhotos.AnyAsync(p => p.Url == address, ct);
}
