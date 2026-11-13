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

    out['error_400_misspelled_opt_in.json'] = {'message': 'fmt_options.agentic_type: Extra inputs are not permitted'}
    out.update(compare_fixtures())
    return out


# u3: the headphones compare use case, as the server spike (spike/agentic-rfc-u3) serves it
HP = {
    'sony-wh-1000xm5': ('WH-1000XM5', 399.99), 'bose-qc-ultra': ('QuietComfort Ultra', 429.00),
    'sennheiser-momentum-4': ('Momentum 4 Wireless', 379.95), 'apple-airpods-max': ('AirPods Max', 549.00),
    'sony-wh-1000xm4': ('WH-1000XM4', 279.99), 'soundcore-space-one': ('Space One', 99.99),
}
XM5, BOSE, M4, APM, XM4, ONE = HP


def hp_item(item_id):
    name, price = HP[item_id]
    return {'matched_terms': [], 'data': {'id': item_id, 'url': SITE.format(item_id),
            'image_url': IMG.format(item_id), 'price': price},
            'value': name, 'is_slotted': False, 'labels': {}, 'strategy': {'id': 'bestsellers'}}


def compare_block(default_criterion_id=None):
    def n(item, kind, text, criterion=None):
        return {'item_id': item, 'kind': kind, 'text': text, **({'criterion': criterion} if criterion else {})}
    block = {
        'type': 'compare',
        'title': 'Worth a look before you buy',
        'text': 'What each one does better than the Space Q45.',
        'items': [{'item_id': XM5, 'role': 'pick'}, {'item_id': BOSE, 'role': 'step_up'}, {'item_id': M4},
                  {'item_id': APM}, {'item_id': XM4}, {'item_id': ONE, 'role': 'cheaper'}],
        'criteria': [
            {'id': 'cr_noise', 'label': 'Noise cancelling', 'text': 'Ranked by noise cancelling.',
             'item_ids': [BOSE, XM5, M4, XM4, ONE]},
            {'id': 'cr_sound', 'label': 'Sound', 'text': 'Ranked by sound quality.',
             'item_ids': [M4, APM, XM5, BOSE, XM4]},
            {'id': 'cr_calls', 'label': 'Call quality', 'text': 'Ranked by call quality.',
             'item_ids': [XM5, BOSE, M4, APM]},
            {'id': 'cr_battery', 'label': 'Battery', 'text': 'Ranked by battery life.',
             'item_ids': [M4, ONE, XM5, XM4, BOSE]},
        ],
        'item_notes': [
            n(XM5, '+', 'Stronger noise cancelling, per reviews', 'cr_noise'),
            n(XM5, '+', 'Clearest calls here, per 2,300 reviews', 'cr_calls'),
            n(XM5, '+', '250 g, 45 g lighter'),
            n(XM5, '-', '30 h battery vs 50 h', 'cr_battery'),
            n(XM5, '=', 'Same LDAC hi-res support', 'cr_sound'),
            n(BOSE, '+', 'Best noise cancelling on planes', 'cr_noise'),
            n(BOSE, '+', 'Top comfort score in reviews'),
            n(BOSE, '-', '24 h battery vs 50 h', 'cr_battery'),
            n(BOSE, '-', 'No LDAC', 'cr_sound'),
            n(M4, '+', '60 h battery, longest here', 'cr_battery'),
            n(M4, '+', 'Detailed, balanced sound, per reviews', 'cr_sound'),
            n(M4, '+', 'Sidetone, so you hear your own voice', 'cr_calls'),
            n(APM, '+', 'Spatial audio, instant iPhone switching', 'cr_sound'),
            n(APM, '-', '385 g, 90 g heavier'),
            n(XM4, '+', 'Folds flat into a smaller case'),
            n(XM4, '=', 'Same LDAC support', 'cr_sound'),
            n(ONE, '=', 'Same app and LDAC support', 'cr_sound'),
            n(ONE, '-', '40 h battery vs 50 h', 'cr_battery'),
        ],
        'results': [hp_item(ONE)],
    }
    if default_criterion_id:
        block['default_criterion_id'] = default_criterion_id
    return block


def compare_fixtures():
    req = {'num_results': 5, 'item_id': 'soundcore-space-q45', 'pod_id': 'pdp_alternatives', 'filters': {},
           'fmt_options': {'agentic_types': ['intent_groups', 'compare']}}
    results = [hp_item(i) for i in [XM5, BOSE, M4, APM, XM4]]
    out = {}
    for shopper, criterion in [('new_visitor', None), ('jordan', 'cr_noise'), ('lena', 'cr_sound'),
                               ('aisha', 'cr_calls')]:
        out[f'pod_compare_{shopper}.json'] = pod_response(
            results, compare_block(criterion), display_name='Similar items',
            result_id=f'c0000000-0000-4000-8000-{shopper:0>12}'[:36], req=req)
    return out


def main():
    for name, body in build().items():
        (HERE / name).write_text(json.dumps(body, indent=2) + '\n')
    print('\n'.join(sorted(build())))


if __name__ == '__main__':
    main()
