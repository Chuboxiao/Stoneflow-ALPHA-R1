"""Rebuild public teaching exhibits from the supplied Alpha Lab PowerPoint.

Use --deck FILE --write for an intentional update, or --deck FILE to compare.
Only aggregates and the page numbers are kept, never notes or raw slides.
"""
import argparse
import hashlib
import json
import posixpath
import re
from math import isclose
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / 'results/r1_review/exhibits.json'
KEYS = ['core', 'ibes', 'issuance', 'ipca']


def require(condition, label):
    if not condition:
        raise ValueError(f'Alpha Lab exhibit mismatch: {label}')


def extract(source):
    with ZipFile(source) as deck:
        def numbers(chart, series, key='val'):
            xml = ElementTree.fromstring(deck.read(f'ppt/charts/chart{chart}.xml'))
            nodes = xml.findall('.//{*}ser')[series].findall('.//{*}'+key+'//{*}v')
            return [float(node.text) for node in nodes]

        def check_text(slide, *parts, notes=False):
            path = f'ppt/slides/slide{slide}.xml'
            if notes:
                # Notes have their own numbering. In this deck slide 56 points to note 58.
                rels = ElementTree.fromstring(deck.read(f'ppt/slides/_rels/slide{slide}.xml.rels'))
                targets = [r.attrib['Target'] for r in rels if r.attrib['Type'].endswith('/notesSlide')]
                require(len(targets)==1, f'{slide} notes relationship')
                path = posixpath.normpath(posixpath.join('ppt/slides', targets[0])).lstrip('/')
            xml = ElementTree.fromstring(deck.read(path))
            text = ' '.join(t.text or '' for t in xml.findall('.//{*}t')).replace('−', '-')
            for v in parts:
                require(str(v) in text, f'{slide} / {v}')
            return text

        # Roundings from text cells without embedded numerical datasets.
        check_text(13, 831, '122.17%', '89.06%')
        check_text(14, '32', '45', '11')
        check_text(15, '39.16', '130')
        check_text(34, '$42.09m 90.12% 322.20 Pass', '$43.70m 89.93% 321.13 Fail',
                   '$30.00m 90.11% 323.01 Pass', '$31.15m 89.92% 322.10 Fail',
                   'Break-even $5.65bn', 'A in USD')
        # PowerPoint's text runs omit the radical. Check the equation's LaTeX description, too.
        equation = ElementTree.fromstring(deck.read('ppt/slides/slide34.xml'))
        require(any(e.get('descr') == r'\alpha_{\mathrm{net}}(A)=373.5152-0.004968765\sqrt{A}'
                    for e in equation.iter()), 'full-execution square-root equation')
        check_text(55, '2% of daily volume to the open', '8% to the close', 'up to 10%',
                   'at most 1% of daily volume', '10,000 shares')
        check_text(55, '373.5152-0.004968765√A', '开盘最多 2,000 股、收盘 8,000 股',
                   '原单覆盖、平均部署、第五日风险保留各达 90%', '年净 FF6 Alpha 点估计至少 2%', notes=True)
        check_text(56, '36.35% to 93.04%', '97.67% to 82.45%', '10% of each auction pool')
        notes = check_text(56, '100 万美元与 1 亿美元指起始本金', '由 36.35% 升到 93.04%', notes=True)
        totals = re.search(r'累计原需求分别为 ([\d,.]+) 万和 ([\d,.]+) 万美元，未成交为 ([\d,.]+) 万和 ([\d,.]+) 万美元', notes)
        require(totals, 'reinvested original order amounts')
        small, large, missed_small, missed_large = (float(t.replace(',', '')) for t in totals.groups())
        check_text(57, 'Auction participation', 'Only 10% had a full capital grid')
        check_text(35, '330.64', '303.06', '21.66', '11.48', '43.69', '4.74', '3.93', '25.37')
        check_text(37, '303.06','1.73','332.15','29.10','1.88','316.03','12.97','1.77',
                   '333.88','30.82','1.82','923','3.74')
        check_text(38,'389','385','42.4%')
        shorts = [[5.462, .123, 3.336], [4.385, .281, 1.061], [4.767, .335, .978],
                  [4.340, .336, .508], [1.330, .095, .504]]
        for row in shorts:
            check_text(38, *(f'{v:.3f}' for v in row))
        span = numbers(38, 1)
        return {
            'deck':'Alpha Lab · The Price of Expectations · 2026.12',
            'fingerprint':hashlib.sha256(source.read_bytes()).hexdigest(),
            'sleeves':KEYS,
            'budget':{'pages':[13], 'active':numbers(8,0), 'forecast':numbers(8,1),
                      'model':numbers(9,1), 'rebalances':22, 'crosses':831, 'gross':[122.17,89.06]},
            'restore':{'pages':[14,15,48], 'sharpeGain':numbers(10,0),
                       'offset':[11, int(numbers(11,0)[0]), 45],
                       'excess':numbers(12,0),'sigma':numbers(12,1)},
            'net':{'pages':[15,48], 'separate':numbers(13,0),'netted':numbers(13,1),
                   'gain':39.16,'alternative':25.37},
            'five':{'pages':[34,55,56], 'fixed':[[4209,90.12,322.20],[4370,89.93,321.13]],
                    'reinvest':[[3000,90.11,323.01],[3115,89.92,322.10]],
                    # USD 10,000: initial, cumulative original demand, unfilled, then % of misses due to volume.
                    'amounts':[[100,small,missed_small,36.35],[10000,large,missed_large,93.04]],
                    'unconstrained':[373.5152,.004968765]},
            'auction':{'pages':[57], 'rates':[1,5,10,20],
                       'coverage':[numbers(42,0),numbers(42,1)],'alpha':[numbers(43,0),numbers(43,1)]},
            'loss':{'pages':[35], 'fixedAlpha':[330.64,303.06],
                    'components':[span[0],-span[1],span[2]], 'total':span[3], 'ci':[11.48,43.69],
                    'short':21.66, 'fees':[4.74,-3.93]},
            'adjust':{'pages':[36,37], 'original':numbers(40,0),'revised':numbers(40,1),
                      'weightChange':numbers(39,0), 'alpha':[303.06,332.15,316.03,333.88],
                      'gain':[0,29.10,12.97,30.82], 'sr':[1.73,1.88,1.77,1.82],
                      'ci':[None,[-.11,58.31],[-1.87,27.82],[11.94,49.71]],
                      'beforeMatch':3.74,'tests':923},
            'short':{'pages':[38], 'cases':shorts, 'recalls':389, 'late':385, 'share':42.4},
        }


def validate(x, review):
    def close(first, second, label, tol=1e-7):
        require(isclose(first, second, abs_tol=tol), label)
    require(x['sleeves']==KEYS and review['meta']['baseline']=='four_iv_k6_r1','version')
    b=x['budget']
    for key in ['active','forecast']:
        close(sum(b[key]),1,key)
    close(b['model'][0]-b['model'][1],b['forecast'][3],'covariance')
    baseline=next(p for p in review['plans'] if p['account']=='V10' and p['bp']==10 and not p['drop'])
    for i,key in enumerate(KEYS):
        close(sum(w[key] for w in review['weights'])/130,b['active'][i],key)
        reduced=next(p for p in review['plans'] if p['account']=='V10' and p['bp']==10
                     and p['drop']==key and p['policy']=='cash')
        close(baseline['sharpe']-reduced['sharpe'],x['restore']['sharpeGain'][i],'cash: '+key)
    close(x['restore']['excess'][0],baseline['excess_ann'],'excess')
    close(x['restore']['sigma'][0],x['restore']['sigma'][2],'risk matching')
    close(sum(x['net']['separate'])-sum(x['net']['netted']),39.27,'gross savings',.01)
    for kind in ['fixed','reinvest']:
        a,z=x['five'][kind]
        require(a[0]<z[0] and a[1]>=90>z[1] and min(a[2],z[2])>=200,'coverage '+kind)
    intercept, impact = x['five']['unconstrained']
    require(intercept>0 and impact>0, 'full-execution model parameters')
    close((intercept / impact)**2 / 1e9, 5.65, 'break-even USD billions', .005)
    amounts = x['five']['amounts']
    require([row[0] for row in amounts]==[100,10000], 'reinvested starting amounts')
    reference = x['auction']['rates'].index(10)
    for i, (start, original, missed, share) in enumerate(amounts):
        require(0 < missed < original and 0 <= share <= 100, 'unfilled order amounts')
        # Appendix amounts are rounded to the nearest $100. Compare in percentage points.
        close(100*(1-missed/original), x['auction']['coverage'][i][reference],
              f'original order value coverage {start}', .0002)
    close(sum(x['loss']['components']),x['loss']['total'],'loss')
    close(sum(x['adjust']['weightChange']),0,'weight sum')
    for i,v in enumerate(x['adjust']['alpha']):
        close(v-x['adjust']['alpha'][0],x['adjust']['gain'][i],'rounded increments',.011)
    require(all(v<90 for v in x['adjust']['original']), 'original order coverage')
    require(len(x['short']['cases'])==5 and x['short']['late']<=x['short']['recalls'],'recall')
    return x


def load_exhibits(review):
    return validate(json.loads(TARGET.read_text(encoding='utf-8')),review)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--deck',type=Path)
    parser.add_argument('--write',action='store_true')
    options=parser.parse_args()
    root=json.loads(TARGET.with_name('review.json').read_text(encoding='utf-8'))
    if options.deck:
        derived=validate(extract(options.deck),root)
        if options.write:
            TARGET.write_text(json.dumps(derived,ensure_ascii=False,allow_nan=False,indent=2)+'\n',
                              encoding='utf-8')
        require(derived==load_exhibits(root),'source and snapshot')
    else:
        if options.write:
            parser.error('--write requires --deck')
        load_exhibits(root)
    print('Checked Alpha Lab exhibits against R1'+(' and the supplied deck.' if options.deck else '.'))
