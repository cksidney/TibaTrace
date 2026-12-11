"""Package the reviewed non-DPIA preparation edition with evidence boundaries."""
import hashlib
import html
import json
import shutil
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from pypdf import PdfReader, PdfWriter
from pypdf.generic import NameObject, TextStringObject
from compliance_pack_settings import CONFIG, ROOT, TMP, PACK_NAME, DISPLAY_DATE

assert CONFIG.get('edition') == '2026-11-02'
manifest = json.loads((TMP/'BUILD_MANIFEST.json').read_text())
renders = {r['source']: r for r in json.loads((TMP/'RENDER_MANIFEST.json').read_text())['documents']}
content = json.loads((TMP/'CONTENT_QA.json').read_text())
layout = json.loads((TMP/'LAYOUT_QA.json').read_text())
visual = json.loads((TMP/'VISUAL_QA.json').read_text())
assert len(manifest['documents']) == len(CONFIG['sources']) == 28
assert not content['omissions'] and not layout['issues']
assert visual['result'] == 'PASS' and visual['pages_reviewed'] == len(layout['pages'])
target = ROOT/'output'/PACK_NAME
target.mkdir(parents=True, exist_ok=True)
sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()

def disposition(name):
    if name.startswith(('02_', '06_', '07_', '10_', '11_', '15_', '16_')) or name=='DHA_CHANGE_AND_RECERTIFICATION_POLICY.md':
        return 'Prepared for adoption and signature'
    if name.startswith(('17_', '30_', '31_')) or name=='DHA_TEST_ENVIRONMENT_AND_ENDPOINT_DECLARATION.md':
        return 'Scope or decision form; execution or approval outstanding'
    if name.startswith(('18_', '29_')):
        return 'Internal report with stated evidence limits'
    if name.startswith(('12_', '13_', '14_')):
        return 'Target specification; conformance not established'
    if name=='DHA_CERTIFICATION_TEST_PLAN.md':
        return 'Unexecuted certification test plan'
    return 'Prepared reference; verify stated evidence and applicability'

for row in manifest['documents']:
    source=ROOT/row['source']; docx=ROOT/row['docx']; render=renders[row['source']]
    assert sha(source)==row['source_sha256'] and sha(docx)==row['docx_sha256']
    assert source.name != '01_DATA_PROTECTION_IMPACT_ASSESSMENT.md'
    group=source.parent.name
    word=target/'Word'/group/docx.name
    pdf=target/'PDF'/group/(docx.stem+'.pdf')
    original=target/'Sources'/group/source.name
    for p in (word,pdf,original): p.parent.mkdir(parents=True,exist_ok=True)
    shutil.copy2(docx,word);shutil.copy2(source,original)
    reader=PdfReader(ROOT/render['pdf']);writer=PdfWriter();writer.clone_document_from_reader(reader)
    for page in writer.pages:
        for reference in page.get('/Annots',[]):
            action=reference.get_object().get('/A')
            if not action: continue
            action=action.get_object()
            for key in ('/URI','/F'):
                value=action.get(key)
                if not value: continue
                stem,mark,fragment=str(value).partition('#')
                if stem.lower().endswith('.docx'):
                    action[NameObject(key)]=TextStringObject(stem[:-5]+'.pdf'+(mark+fragment if mark else ''))
    writer.add_metadata({'/Author':'Esenai Group Ltd','/Title':row['title'],'/Subject':'TibaTrace DHA preparation edition '+DISPLAY_DATE})
    with pdf.open('wb') as f: writer.write(f)
    check=PdfReader(pdf)
    assert len(check.pages)==render['pages']
    for a,b in zip(reader.pages,check.pages):
        assert a.get_contents().get_data()==b.get_contents().get_data()
    assert pdf.stat().st_size<=2_000_000
    standalone=ROOT/'output/pdf'/('TibaTrace_Esenai_Group_'+CONFIG['edition'])/group/pdf.name
    standalone.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(pdf,standalone)
    row.update(word=str(word.relative_to(target)),pdf=str(pdf.relative_to(target)),pages=render['pages'],pdf_sha256=sha(pdf),disposition=disposition(source.name))

shutil.copytree(ROOT/'docs/compliance/brand',target/'Brand',dirs_exist_ok=True)
shutil.copytree(ROOT/'docs/compliance/brand',target/'Sources/brand',dirs_exist_ok=True)
shutil.copy2(ROOT/'docs/compliance/dha/DHA_EVIDENCE_SUMMARY_2026-11-02.json',target/'EVIDENCE_SUMMARY.json')
readme=f'''# TibaTrace and Esenai Group DHA preparation pack

Edition {DISPLAY_DATE}. Open START_HERE.html for individual Word and PDF files.

This pack contains 28 documents prepared for the non-DPIA attachment workstream.
The PDF copies are each below the DHA public guidance limit of 2 MB. Match the
actual application's generated mandatory checklist before uploading. Corporate
certificate originals are held separately and must be attached unchanged.

Policies include complete proposals and usable signature records. Their adoption
is not signed by the preparer. Retention start events, backup schedules and
recovery objectives are explicit proposals for accountable legal/controller and
operating review. The effective date is the date of actual adoption. An internal
security report and a recovery verification report describe real retained
engineering evidence with its scope and date. The penetration-testing document is
an assessment scope and acceptance record; no independent pass is invented.

The DPIA and current Tax Compliance Certificate are excluded. The separate DPIA
remains Not Approved. Independent security/retest evidence, a full production
restore with measured RPO/RTO, hosting/custody/operating evidence and actual
signatures remain open where stated. Blank signature and execution fields are
intentional forms. No new laboratory, independent, production or issuer acceptance
is represented by writing these documents.

The last accepted server evidence is rc75 dated 26 October 2026. This edition does
not claim a fresh live audit. Seventy retained evidence files were rehashed on
2 November with no mismatch. See EVIDENCE_SUMMARY.json. The internal scans are
release-specific, not new scans. Native-client installed versions require separate
acceptance. Malware scanning stays deferred with NOT_SCANNED provenance; national,
HIE, RX and checkout integrations remain disabled. No timer, enforcement, provider
or deletion operation was activated by preparing this pack.

Word and PDF copies have matching group layouts and paired links. External source
links, including the separate DPIA and release record, open the repository or
authority page. Markdown sources and brand assets are included. MANIFEST.json
records content and file hashes and document dispositions; SHA256SUMS covers pack
files. Restricted raw reports, credentials, keys and patient records are excluded.
'''
(target/'README.md').write_text(readme)
rows=[]
for r in manifest['documents']:
    rows.append('<tr><td>'+html.escape(r['document_id'])+'</td><td>'+html.escape(r['title'])+'</td><td>'+html.escape(r['disposition'])+'</td><td><a href="'+html.escape(r['pdf'])+'">PDF</a> &nbsp; <a href="'+html.escape(r['word'])+'">Word</a></td></tr>')
index='''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TibaTrace DHA document preparation</title><style>body{font:16px/1.55 Arial,sans-serif;color:#172b42;max-width:1180px;margin:40px auto;padding:0 24px}header{display:flex;align-items:center;justify-content:space-between;margin-bottom:32px}header img:first-child{width:150px}header img:last-child{width:210px}h1{color:#000;font-size:30px}table{border-collapse:collapse;width:100%;font-size:14px}th,td{padding:12px;border:1px solid #d9d9d9;text-align:left}th{background:#143455;color:white}tr:nth-child(even){background:#f2f5f8}a{color:#143455}td:last-child{white-space:nowrap}</style><header><img src="Brand/tibatrace-logo.jpeg" alt="TibaTrace"><img src="Brand/esenai-group-logo.png" alt="Esenai Group"></header><h1>TibaTrace DHA document preparation</h1><p>Esenai Group Ltd · 2 November 2026 · 28 documents</p><p>Prepared for review and signature. DPIA and Tax Compliance excluded. Independent reports, actual operating evidence and accountable signatures remain required where stated.</p><p>Start with SYS 27 attachment checklist and SYS 31 approval record. All PDFs are below 2 MB. Match the mandatory checklist generated by your DHA self-attestation.</p><table><thead><tr><th>Document ID</th><th>Document</th><th>Disposition</th><th>Open</th></tr></thead><tbody>'''+''.join(rows)+'''</tbody></table><p>See README.md, EVIDENCE_SUMMARY.json and MANIFEST.json for evidence dates, limitations and file integrity.</p></html>'''
(target/'START_HERE.html').write_text(index)
manifest.update(documents_count=28,total_rendered_pages=len(layout['pages']),disposition=CONFIG['status'],pdf_limit_bytes=2_000_000,visual_review=visual,content_checks=content['paragraph_heading_code_and_cell_checks'])
(target/'MANIFEST.json').write_text(json.dumps(manifest,indent=2)+'\n')
checks=[]
for p in sorted(target.rglob('*')):
    if p.is_file() and p.name!='SHA256SUMS': checks.append(sha(p)+'  '+p.relative_to(target).as_posix())
(target/'SHA256SUMS').write_text('\n'.join(checks)+'\n')
archive=ROOT/'output'/(PACK_NAME+'.zip')
with ZipFile(archive,'w',ZIP_DEFLATED,compresslevel=8) as z:
    for p in sorted(target.rglob('*')):
        if p.is_file(): z.write(p,str(Path(PACK_NAME)/p.relative_to(target)))
with ZipFile(archive) as z: assert z.testzip() is None
print(json.dumps({'archive':str(archive),'bytes':archive.stat().st_size,'documents':28,'pages':len(layout['pages']),'checksummed_files':len(checks)},indent=2))
