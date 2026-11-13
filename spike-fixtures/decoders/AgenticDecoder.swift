// Compile-checked sketch of a Codable decoder for RFC rev 45 `response.agentic`.
// Build and run against the fixtures:
//   swiftc -O spike-fixtures/decoders/AgenticDecoder.swift -o /tmp/agentic-decoder && /tmp/agentic-decoder spike-fixtures/*.json
// Not wired into constructorio-client-swift, which parses responses with JSONSerialization and
// keeps no raw response (see the spike report).
import Foundation

/// Arbitrary JSON, needed because result `data` is open-ended. The Swift SDK uses [String: Any] instead.
enum JSONValue: Codable, Equatable {
    case string(String), number(Double), bool(Bool), object([String: JSONValue]), array([JSONValue]), null

    init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if c.decodeNil() { self = .null }
        else if let v = try? c.decode(Bool.self) { self = .bool(v) }
        else if let v = try? c.decode(Double.self) { self = .number(v) }
        else if let v = try? c.decode(String.self) { self = .string(v) }
        else if let v = try? c.decode([JSONValue].self) { self = .array(v) }
        else { self = .object(try c.decode([String: JSONValue].self)) }
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        switch self {
        case .string(let v): try c.encode(v)
        case .number(let v): try c.encode(v)
        case .bool(let v): try c.encode(v)
        case .object(let v): try c.encode(v)
        case .array(let v): try c.encode(v)
        case .null: try c.encodeNil()
        }
    }
}

struct ResultItem: Codable {
    struct ItemData: Codable {
        let id: String?
        let variationId: String?
        enum CodingKeys: String, CodingKey { case id, variationId = "variation_id" }
    }
    let value: String
    let data: ItemData
    let isSlotted: Bool?
    let labels: [String: JSONValue]?
    enum CodingKeys: String, CodingKey { case value, data, isSlotted = "is_slotted", labels }
}

/// Reserved: never sent to a client that lists only `intent_groups`. Kept to decide whether to render the chip.
struct ChipAction: Codable { let type: String }

struct Chip: Codable {
    let id: String
    let label: String
    let text: String?
    let itemIds: [String]
    let action: ChipAction?
    enum CodingKeys: String, CodingKey { case id, label, text, itemIds = "item_ids", action }
}

struct ItemNote: Codable {
    let itemId: String
    let text: String
    enum CodingKeys: String, CodingKey { case itemId = "item_id", text }
}

struct IntentGroups: Codable {
    let title: String?
    let text: String?
    let chips: [Chip]
    let itemNotes: [ItemNote]?
    let results: [ResultItem]?
    enum CodingKeys: String, CodingKey { case title, text, chips, itemNotes = "item_notes", results }
}

/// `type` is an open string: an enum needs a catch-all case, and the payload is chosen by peeking at `type`.
enum Agentic: Decodable {
    case intentGroups(IntentGroups)
    case unknown(type: String)

    private enum TypeKey: String, CodingKey { case type }

    init(from decoder: Decoder) throws {
        let type = try decoder.container(keyedBy: TypeKey.self).decode(String.self, forKey: .type)
        switch type {
        case "intent_groups":
            // A malformed known type also renders classic, rather than failing the whole response
            if let block = try? IntentGroups(from: decoder) { self = .intentGroups(block) }
            else { self = .unknown(type: type) }
        default:
            self = .unknown(type: type)
        }
    }
}

struct PodResponse: Decodable {
    struct Pod: Decodable {
        let id: String
        let displayName: String?
        enum CodingKeys: String, CodingKey { case id, displayName = "display_name" }
    }
    struct Inner: Decodable {
        let pod: Pod?
        let results: [ResultItem]
        let totalNumResults: Int?
        /// try? so a broken block can never fail the classic results
        let agentic: Agentic?
        enum CodingKeys: String, CodingKey { case pod, results, totalNumResults = "total_num_results", agentic }
        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            pod = try c.decodeIfPresent(Pod.self, forKey: .pod)
            results = try c.decode([ResultItem].self, forKey: .results)
            totalNumResults = try c.decodeIfPresent(Int.self, forKey: .totalNumResults)
            agentic = (try? c.decodeIfPresent(Agentic.self, forKey: .agentic)) ?? nil
        }
    }
    let response: Inner
    let resultId: String?
    enum CodingKeys: String, CodingKey { case response, resultId = "result_id" }
}

struct PageResponse: Decodable {
    struct PagePod: Decodable {
        let podId: String
        let resultId: String
        let response: PodResponse.Inner
        enum CodingKeys: String, CodingKey { case podId = "pod_id", resultId = "result_id", response }
    }
    struct Inner: Decodable { let pods: [PagePod] }
    let response: Inner
}

/// What a renderer shows for a chip: tiles from results then agentic.results, every tile per id.
func chipTiles(_ inner: PodResponse.Inner, _ block: IntentGroups, _ chip: Chip) -> [String] {
    let pool = inner.results + (block.results ?? [])
    return chip.itemIds.flatMap { id in pool.filter { $0.data.id == id }.map { "\(id)\($0.data.variationId.map { "#\($0)" } ?? "")" } }
}

func describe(_ inner: PodResponse.Inner) -> String {
    switch inner.agentic {
    case nil: return "classic (no agentic)"
    case .unknown(let type)?: return "classic (unknown type \(type))"
    case .intentGroups(let block)?:
        let chips = block.chips.filter { $0.action == nil }.map { "\($0.id)=\(chipTiles(inner, block, $0))" }
        return "intent_groups title=\(block.title ?? "-") chips=\(chips)"
    }
}

for path in CommandLine.arguments.dropFirst() {
    let name = (path as NSString).lastPathComponent
    let data = try Data(contentsOf: URL(fileURLWithPath: path))
    if name.hasPrefix("page_") {
        let page = try JSONDecoder().decode(PageResponse.self, from: data)
        for pod in page.response.pods { print("\(name) \(pod.podId): \(describe(pod.response))") }
    } else if name.hasPrefix("pod_") {
        let pod = try JSONDecoder().decode(PodResponse.self, from: data)
        print("\(name): \(describe(pod.response))")
    }
}
