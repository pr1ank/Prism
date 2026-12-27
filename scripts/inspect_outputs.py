"""Optional developer QA: render and inspect a generated PDF and PPTX package.

Requires PyMuPDF (pip install pymupdf). Does not execute analyzed source.
"""
import argparse
import json
import pathlib
import zipfile
import xml.etree.ElementTree as ET
import pymupdf as fitz

parser = argparse.ArgumentParser()
parser.add_argument('output', type=pathlib.Path)
parser.add_argument('--renders', type=pathlib.Path, default=pathlib.Path('tmp/rendered'))
args = parser.parse_args()
args.renders.mkdir(parents=True, exist_ok=True)
pdf = fitz.open(args.output / 'presentation.pdf')
report = {'pages': len(pdf), 'outside_page_text': [], 'slides': []}
for index, page in enumerate(pdf):
    page.get_pixmap(matrix=fitz.Matrix(1.5, 1.5), alpha=False).save(args.renders / f'slide-{index+1:02}.png')
    for block in page.get_text('dict')['blocks']:
        for line in block.get('lines', []):
            for span in line.get('spans', []):
                if not page.rect.contains(fitz.Rect(span['bbox'])):
                    report['outside_page_text'].append({'page': index+1, 'text': span['text']})
    report['slides'].append({'page': index+1, 'text': page.get_text()})
with zipfile.ZipFile(args.output / 'presentation.pptx') as archive:
    slides = [n for n in archive.namelist() if n.startswith('ppt/slides/slide') and n.endswith('.xml')]
    assert len(slides) == len(pdf), 'PPTX/PDF counts differ'
    for name in archive.namelist():
        if name.endswith(('.xml', '.rels')):
            ET.fromstring(archive.read(name))
    report['editable_slides'] = len(slides)
    report['embedded_svgs'] = len([n for n in archive.namelist() if n.endswith('.svg')])
(args.renders / 'inspection.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
print(json.dumps({k:v for k,v in report.items() if k != 'slides'}, indent=2))
