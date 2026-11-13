// Sketch of a C# record decoder for RFC rev 45 `response.agentic`, in the style of
// constructorio-netcore (netstandard2.0, LangVersion latest, Newtonsoft.Json 13).
// NOT COMPILED: no dotnet SDK on the machine that wrote it.
// To try it: `dotnet new console`, add Newtonsoft.Json, drop this file in, run with fixture paths.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

// Positional records use `init` setters, which netstandard2.0 lacks: every record type in the SDK
// needs this shim (or the SDK keeps its mutable `{ get; set; }` classes).
namespace System.Runtime.CompilerServices
{
    internal static class IsExternalInit { }
}

namespace Constructorio_NET.Spike
{
    public record ItemData(
        [property: JsonProperty("id")] string? Id,
        [property: JsonProperty("variation_id")] string? VariationId)
    {
        // Result data is open-ended; the SDK's ResultData keeps the rest the same way
        [JsonExtensionData] public IDictionary<string, JToken>? Extra { get; init; }
    }

    public record ResultItem(
        [property: JsonProperty("value")] string Value,
        [property: JsonProperty("data")] ItemData Data,
        [property: JsonProperty("is_slotted")] bool? IsSlotted);

    /// <summary>Reserved; never sent to a client that lists only intent_groups.</summary>
    public record ChipAction([property: JsonProperty("type")] string Type);

    public record Chip(
        [property: JsonProperty("id")] string Id,
        [property: JsonProperty("label")] string Label,
        [property: JsonProperty("text")] string? Text,
        [property: JsonProperty("item_ids")] IReadOnlyList<string> ItemIds,
        [property: JsonProperty("action")] ChipAction? Action);

    public record ItemNote(
        [property: JsonProperty("item_id")] string ItemId,
        [property: JsonProperty("text")] string Text);

    /// <summary>
    /// `type` is an open string, so the base record carries it as a string and a converter picks the
    /// subtype; an unknown type decodes to <see cref="UnknownAgentic"/> and the client renders classic.
    /// </summary>
    [JsonConverter(typeof(AgenticConverter))]
    public abstract record Agentic(string Type, string? Title, string? Text, IReadOnlyList<ResultItem>? Results);

    public sealed record UnknownAgentic(string Type) : Agentic(Type, null, null, null);

    public sealed record IntentGroups(
        string? Title,
        string? Text,
        IReadOnlyList<Chip> Chips,
        IReadOnlyList<ItemNote>? ItemNotes,
        IReadOnlyList<ResultItem>? Results) : Agentic("intent_groups", Title, Text, Results);

    public sealed class AgenticConverter : JsonConverter<Agentic>
    {
        public override bool CanWrite => false;

        public override Agentic? ReadJson(JsonReader reader, Type objectType, Agentic? existingValue, bool hasExistingValue, JsonSerializer serializer)
        {
            if (reader.TokenType == JsonToken.Null) return null;
            var obj = JObject.Load(reader);
            var type = obj.Value<string>("type") ?? "";
            if (type != "intent_groups") return new UnknownAgentic(type);
            try
            {
                return new IntentGroups(
                    obj.Value<string>("title"),
                    obj.Value<string>("text"),
                    obj["chips"]?.ToObject<List<Chip>>(serializer) ?? new List<Chip>(),
                    obj["item_notes"]?.ToObject<List<ItemNote>>(serializer),
                    obj["results"]?.ToObject<List<ResultItem>>(serializer));
            }
            catch (JsonException)
            {
                // A malformed block must not fail the classic results
                return new UnknownAgentic(type);
            }
        }

        public override void WriteJson(JsonWriter writer, Agentic? value, JsonSerializer serializer) =>
            throw new NotSupportedException();
    }

    public record Pod(
        [property: JsonProperty("id")] string Id,
        [property: JsonProperty("display_name")] string? DisplayName);

    public record PodInner(
        [property: JsonProperty("pod")] Pod? Pod,
        [property: JsonProperty("results")] IReadOnlyList<ResultItem> Results,
        [property: JsonProperty("total_num_results")] int TotalNumResults,
        [property: JsonProperty("agentic")] Agentic? Agentic);

    public record PodResponse(
        [property: JsonProperty("result_id")] string? ResultId,
        [property: JsonProperty("response")] PodInner Response);

    public record PagePod(
        [property: JsonProperty("pod_id")] string PodId,
        [property: JsonProperty("result_id")] string ResultId,
        [property: JsonProperty("response")] PodInner Response);

    public record PageInner([property: JsonProperty("pods")] IReadOnlyList<PagePod> Pods);

    public record PageResponse([property: JsonProperty("response")] PageInner Response);

    public static class Program
    {
        static string Describe(PodInner inner) => inner.Agentic switch
        {
            null => "classic (no agentic)",
            UnknownAgentic u => $"classic (unknown type {u.Type})",
            IntentGroups g => $"intent_groups title={g.Title} chips=" + string.Join(",",
                g.Chips.Where(c => c.Action is null).Select(c => c.Id + "=[" + string.Join(" ",
                    c.ItemIds.SelectMany(id => inner.Results.Concat(g.Results ?? new List<ResultItem>())
                        .Where(r => r.Data.Id == id).Select(r => id))) + "]")),
            _ => "classic",
        };

        public static void Main(string[] paths)
        {
            foreach (var path in paths)
            {
                var name = Path.GetFileName(path);
                var json = File.ReadAllText(path);
                if (name.StartsWith("page_"))
                {
                    var page = JsonConvert.DeserializeObject<PageResponse>(json)!;
                    foreach (var pod in page.Response.Pods) Console.WriteLine($"{name} {pod.PodId}: {Describe(pod.Response)}");
                }
                else if (name.StartsWith("pod_"))
                {
                    var pod = JsonConvert.DeserializeObject<PodResponse>(json)!;
                    Console.WriteLine($"{name}: {Describe(pod.Response)}");
                }
            }
        }
    }
}
