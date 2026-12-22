namespace Harness.Models;

// The address of a photo a tool returned, such as an event's picture. Replies may only load these: an address
// the model writes itself could carry private text to someone else's server.
public class ShownPhoto : IProfileOwned
{
    public int Id { get; set; }
    public int ProfileId { get; set; }
    public string Url { get; set; } = "";
}
