# /// script
# requires-python = ">=3.11"
# ///
"""Writes the spike's RFC-conforming pod and page responses. Run: uv run --script generate.py"""
import copy
import json
from pathlib import Path

HERE = Path(__file__).parent
IMG = 'https://cdn.example.com/img/{}.jpg'
SITE = 'https://shop.example.com/p/{}'

CATALOG = {
    'birkenstock-boston': 'Boston',
    'birkenstock-arizona-eva': 'Arizona EVA',
    'birkenstock-gizeh': 'Gizeh',
    'birkenstock-milano': 'Milano',
    'birkenstock-madrid-bf': 'Madrid',
    'birkenstock-mayari': 'Mayari',
    'birkenstock-kyoto': 'Kyoto',
}


def item(item_id, *, slotted=False, variation_id=None, price=None, labels=None, strategy='alternative_items'):
    data = {
        'id': item_id,
        'url': SITE.format(item_id),
        'image_url': IMG.format(variation_id or item_id),
        'price': price or 99.0,
    }
    if variation_id:
        data['variation_id'] = variation_id
    return {
        'matched_terms': [],
        'data': data,
        'value': CATALOG[item_id],
        'is_slotted': slotted,
        'labels': labels or {},
        'strategy': {'id': strategy},
    }


def classic_results():
    return [item(i) for i in ['birkenstock-boston', 'birkenstock-arizona-eva', 'birkenstock-gizeh', 'birkenstock-milano']]


def request(pod_id='pdp_alternatives', num_results=4, agentic_types=('intent_groups',)):
    req = {'num_results': num_results, 'item_id': 'birkenstock-arizona', 'pod_id': pod_id, 'filters': {}}
    if agentic_types:
        req['fmt_options'] = {'agentic_types': list(agentic_types)}
    return req


def pod_response(results, agentic=None, *, pod_id='pdp_alternatives', display_name='You may also like',
                 result_id='3f9c2a10-0000-4000-8000-000000000001', req=None):
    response = {
        'pod': {'id': pod_id, 'display_name': display_name},
        'results': results,
        'total_num_results': len(results),
    }
    if agentic is not None:
        response['agentic'] = agentic
    return {'request': req or request(pod_id), 'response': response, 'result_id': result_id}


def rfc_agentic():
    # The RFC's own example, with full item data
    return {
        'type': 'intent_groups',
        'title': 'Other ways to go',
        'text': 'Same easy slip-on, different strengths.',
        'chips': [
            {'id': 'c_dressier', 'label': 'Dressier', 'item_ids': ['birkenstock-madrid-bf', 'birkenstock-gizeh']},
            {'id': 'c_water', 'label': 'For water', 'item_ids': ['birkenstock-arizona-eva', 'birkenstock-boston']},
        ],
        'item_notes': [{'item_id': 'birkenstock-arizona-eva', 'text': 'Waterproof EVA with the same footbed.'}],
        'results': [item('birkenstock-madrid-bf')],
    }


FALLBACK_REASONS = [
    'not_opted_in', 'no_content', 'lookup_timeout', 'lookup_error',
    'thin_after_rules', 'thin_after_dedup', 'thin_after_cap',
]


def build():
    out = {}
    out['pod_served.json'] = pod_response(classic_results(), rfc_agentic())

    out['pod_classic_arm.json'] = pod_response(classic_results())
    for reason in FALLBACK_REASONS:
        req = request() if reason != 'not_opted_in' else request(agentic_types=())
        # A fallback is byte-identical to the classic arm for a client; the reason is only in
        # the query results log and the explain output (whose shape the RFC doesn't give).
        out[f'pod_fallback_{reason}.json'] = pod_response(classic_results(), req=req)

    unknown_type = rfc_agentic()
    unknown_type.update(type='compare', columns=[{'id': 'col_1', 'label': 'Waterproof'}])
    del unknown_type['chips']
    del unknown_type['item_notes']
    out['pod_unknown_type.json'] = pod_response(classic_results(), unknown_type)

    unknown_fields = rfc_agentic()
    unknown_fields['subtitle'] = 'A field this client does not know'
    unknown_fields['chips'][0]['icon'] = 'sparkle'
    unknown_fields['chips'][1]['badge'] = {'text': 'New'}
    unknown_fields['item_notes'][0]['source'] = 'reviews'
    unknown_fields['disclosure'] = {'text': 'AI-generated'}
    resp = pod_response(classic_results(), unknown_fields)
    resp['response']['agentic_debug'] = {'unknown': True}
    out['pod_unknown_fields.json'] = resp

    reserved = rfc_agentic()
    reserved['default_chip_id'] = 'c_water'
    reserved['chips'].append({
        'id': 'c_refine_wide', 'label': 'Wide fit', 'item_ids': ['birkenstock-boston', 'birkenstock-gizeh'],
        'action': {'type': 'refine', 'filter': {'name': 'width', 'value': ['wide']}},
    })
    reserved['chips'].append({
        'id': 'c_ask', 'label': 'Ask anything', 'item_ids': [],
        'action': {'type': 'open_agent'},
    })
    reserved['chips'].append({
        'id': 'c_future', 'label': 'Teleport', 'item_ids': ['birkenstock-milano', 'birkenstock-boston'],
        'action': {'type': 'teleport'},
    })
    resp = pod_response(classic_results(), reserved)
    resp['response']['agentic_promises'] = [{'pod': 'pdp_alternatives', 'mode': 'expand', 'method': 'GET',
                                             'callback_url': 'https://example.invalid/cb', 'body': {}}]
    out['pod_reserved_fields.json'] = resp

    # Edge cases the RFC's rendering rules name
    edge_results = [
        item('birkenstock-boston', variation_id='boston-taupe'),
        item('birkenstock-boston', variation_id='boston-black'),
        item('birkenstock-mayari', labels={'sl_campaign_id': 'cmp_1', 'sl_campaign_owner': 'Birkenstock'}),
        item('birkenstock-kyoto', slotted=True),
        item('birkenstock-gizeh'),
    ]
    edge_agentic = {
        'type': 'intent_groups',
        'title': 'Other ways to go',
        'text': 'Same easy slip-on, different strengths.',
        'chips': [
            {'id': 'c_classic', 'label': 'Classic cork', 'text': 'The cork footbed, two ways.',
             'item_ids': ['birkenstock-boston', 'birkenstock-gizeh', 'birkenstock-boston']},
            {'id': 'c_dressier', 'label': 'Dressier',
             'item_ids': ['birkenstock-madrid-bf', 'birkenstock-gone', 'birkenstock-gizeh']},
        ],
        'item_notes': [
            {'item_id': 'birkenstock-boston', 'text': 'Closed toe for cooler days.'},
            {'item_id': 'birkenstock-madrid-bf', 'text': 'One strap, narrower look.'},
        ],
        'results': [item('birkenstock-madrid-bf')],
    }
    out['pod_served_edge_cases.json'] = pod_response(edge_results, edge_agentic,
                                                     req=request(num_results=5))

    # A page: one classic pod, two agentic pods. Each pod carries its own result_id.
    def page_pod(pod_id, display_name, result_id, results, agentic=None):
        r = pod_response(results, agentic, pod_id=pod_id, display_name=display_name, result_id=result_id,
                         req=request(pod_id))
        return {'pod_id': pod_id, 'result_id': result_id, 'request': r['request'], 'response': r['response']}

    second = {
        'type': 'intent_groups',
        'title': 'Finish the look',
        'text': 'Pairs well with the Arizona.',
        'chips': [
            {'id': 'c_socks', 'label': 'Socks', 'item_ids': ['birkenstock-kyoto', 'birkenstock-mayari']},
            {'id': 'c_care', 'label': 'Care', 'text': 'Keep the cork sealed.', 'item_ids': ['birkenstock-mayari', 'birkenstock-kyoto']},
        ],
        'item_notes': [{'item_id': 'birkenstock-kyoto', 'text': 'Same footbed in a closed shoe.'}],
    }
    out['page_two_agentic_pods.json'] = {
        'request': {'page_id': 'pdp_page', 'item_id': 'birkenstock-arizona',
                    'fmt_options': {'agentic_types': ['intent_groups']}},
        'response': {
            'page_id': 'pdp_page',
            'display_name': 'PDP page',
            'page_type': 'pdp',
            'pods': [
                page_pod('pdp_trending', 'Trending', '7a10aaaa-0000-4000-8000-000000000001',
                         [item('birkenstock-milano')]),
                page_pod('pdp_alternatives', 'You may also like', '8d21bbbb-0000-4000-8000-000000000002',
                         [item(i) for i in ['birkenstock-boston', 'birkenstock-arizona-eva', 'birkenstock-gizeh']],
                         {**rfc_agentic(), 'chips': [
                             {'id': 'c_dressier', 'label': 'Dressier', 'item_ids': ['birkenstock-madrid-bf', 'birkenstock-gizeh']},
                             {'id': 'c_water', 'label': 'For water', 'item_ids': ['birkenstock-arizona-eva', 'birkenstock-boston']},
                         ]}),
                page_pod('pdp_complements', 'Complete the look', '9e32cccc-0000-4000-8000-000000000003',
                         [item('birkenstock-kyoto'), item('birkenstock-mayari')], second),
            ],
        },
        'result_id': 'page0000-0000-4000-8000-000000000000',
    }

    out.update(outfit_fixtures())

    out['error_400_misspelled_opt_in.json'] = {'message': 'fmt_options.agentic_type: Extra inputs are not permitted'}
    return out


NORTHWIND = {
    'nw-coat': ('Camel wool coat', 229), 'nw-greytr': ('Grey wool trousers', 99),
    'nw-loafers': ('Brown suede loafers', 129), 'nw-oxford': ('White Oxford shirt', 69),
    'nw-jeans': ('Dark-wash jeans', 79), 'nw-chelsea': ('Suede Chelsea boots', 149),
    'nw-poplin': ('Light-blue poplin shirt', 59), 'nw-charcoal': ('Charcoal tailored trousers', 109),
    'nw-blackloaf': ('Black leather loafers', 139), 'nw-belt': ('Brown leather belt', 45),
    'nw-sneakers': ('White leather sneakers', 95), 'nw-tote': ('Canvas tote', 35),
    'nw-cords': ('Olive cord trousers', 89), 'nw-desertb': ('Sand desert boots', 119),
}


def nw_item(item_id):
    name, price = NORTHWIND[item_id]
    return {'matched_terms': [], 'data': {'id': item_id, 'url': SITE.format(item_id), 'image_url': IMG.format(item_id), 'price': price},
            'value': name, 'is_slotted': False, 'labels': {}, 'strategy': {'id': 'complementary_items'}}


def outfit_look(chip_id, label, text, slots):
    chip = {'id': chip_id, 'label': label, 'text': text, 'item_ids': [ids[0] for _, _, ids in slots]}
    look = {'chip_id': chip_id, 'add_id': f'{chip_id}__add',
            'slots': [{'id': f'{chip_id}__{sid}', 'label': slabel, 'item_ids': ids} for sid, slabel, ids in slots]}
    return chip, look


def outfit_fixtures():
    # mirrors test_pods_agentic_outfit.py on autocomplete spike/agentic-rfc-u5: pdp_outfit_keep, Sam
    looks = [
        outfit_look('o_closet', 'With your closet', 'Built around pieces you already own.', [
            ('shirt', 'Shirt', ['nw-oxford', 'nw-poplin']), ('trousers', 'Trousers', ['nw-jeans', 'nw-charcoal', 'nw-greytr']),
            ('shoes', 'Shoes', ['nw-chelsea', 'nw-desertb', 'nw-sneakers'])]),
        outfit_look('o_fall', 'The Fall Look', 'From the Fall campaign photo.', [
            ('coat', 'Coat', ['nw-coat', 'nw-cords']), ('trousers', 'Trousers', ['nw-greytr', 'nw-charcoal']),
            ('shoes', 'Shoes', ['nw-loafers', 'nw-desertb'])]),
        outfit_look('o_dress', 'Dress it up', 'Navy and grey keep it sharp for dinner.', [
            ('trousers', 'Trousers', ['nw-greytr', 'nw-charcoal']), ('shoes', 'Shoes', ['nw-chelsea', 'nw-blackloaf']),
            ('belt', 'Belt', ['nw-belt'])]),
        outfit_look('o_weekend', 'Weekend', 'Easy layers for a Saturday.', [
            ('trousers', 'Trousers', ['nw-jeans', 'nw-cords']), ('shoes', 'Shoes', ['nw-sneakers', 'nw-desertb']),
            ('bag', 'Bag', ['nw-tote'])]),
    ]
    results = [nw_item(i) for i in ['nw-poplin', 'nw-greytr', 'nw-sneakers', 'nw-jeans', 'nw-belt']]
    extras = ['nw-oxford', 'nw-charcoal', 'nw-chelsea', 'nw-desertb', 'nw-coat', 'nw-cords', 'nw-loafers', 'nw-blackloaf', 'nw-tote']
    agentic = {
        'type': 'outfit', 'title': 'Ways to wear it', 'text': 'Whole looks built around this sweater.',
        'chips': [c for c, _ in looks], 'looks': [lk for _, lk in looks], 'default_chip_id': 'o_closet',
        'owned_item_ids': ['nw-oxford', 'nw-jeans'], 'results': [nw_item(i) for i in extras],
    }
    req = {'num_results': 5, 'item_id': 'nw-sweater', 'pod_id': 'pdp_outfit', 'filters': {},
           'fmt_options': {'agentic_types': ['outfit']}}
    served = {'request': req, 'response': {'pod': {'id': 'pdp_outfit', 'display_name': 'Complete the look'},
              'results': results, 'total_num_results': 5, 'agentic': agentic},
              'result_id': '8d21dddd-0000-4000-8000-0000000000u5'}
    # what a v1 client would get if the server put occasions in an intent_groups block: the look's
    # pieces as a flat chip, no slots, swaps, anchor or owned markers
    flattened = copy.deepcopy(served)
    flattened['request']['fmt_options'] = {'agentic_types': ['intent_groups']}
    flattened['response']['agentic'] = {
        'type': 'intent_groups', 'title': agentic['title'], 'text': agentic['text'],
        'chips': [{k: v for k, v in c.items()} for c, _ in looks],
        'results': [nw_item(i) for i in ['nw-oxford', 'nw-charcoal', 'nw-chelsea', 'nw-coat', 'nw-loafers', 'nw-tote']],
    }
    return {'pod_outfit_served.json': served, 'pod_outfit_flattened_as_intent_groups.json': flattened}


def main():
    for name, body in build().items():
        (HERE / name).write_text(json.dumps(body, indent=2) + '\n')
    print('\n'.join(sorted(build())))


if __name__ == '__main__':
    main()
