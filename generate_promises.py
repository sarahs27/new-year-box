"""Generate the 70-card collection from licensed verse-per-line source archives.
Run from your Vite project root: python generate_promises.py --irv
No external Python packages are required.
"""
import argparse, io, json, re, sys, urllib.request, zipfile
from pathlib import Path

BOOKS = {
 'Mark': ('MRK','Mar','Mrk','Mk','మార్కు','मरकुस'),
 'Exodus': ('EXO','Exod','Exo','Ex','నిర్గమకాండము','निर्गमन'),
 'Judges': ('JDG','Jdg','Judg','Jg','న్యాయాధిపతులు','न्यायियों'),
 'Hebrews': ('HEB','Heb','హెబ్రీయులకు','इब्रानियों'),
 'Genesis': ('GEN','Gen','Ge','Gn','ఆదికాండము','उत्पत्ति'),
 'Psalm': ('PSA','Psa','Ps','Psm','కీర్తనలు','भजन संहिता'),
 'Deuteronomy': ('DEU','Deut','Deu','Dt','ద్వితీయోపదేశకాండము','व्यवस्थाविवरण'),
 'Jude': ('JUD','Jud','Jude','యూదా','यहूदा'),
 'Joshua': ('JOS','Josh','Jos','యెహోషువ','यहोशू'),
 'Haggai': ('HAG','Hag','హగ్గయి','हाग्गै'),
 '2 Thessalonians': ('2TH','2Th','2Thess','2Ts','2 థెస్సలొనీకయులకు','2 थिस्सलुनीकियों'),
 'Jeremiah': ('JER','Jer','యిర్మీయా','यिर्मयाह'),
 'Isaiah': ('ISA','Isa','Is','యెషయా','यशायाह'),
 'Acts': ('ACT','Act','Ac','అపొస్తలుల కార్యములు','प्रेरितों के काम'),
 'Ruth': ('RUT','Rut','Ru','రూతు','रूत'),
 'Ezekiel': ('EZK','Eze','Ezek','Ezk','యెహెజ్కేలు','यहेजकेल'),
 '2 Chronicles': ('2CH','2Ch','2Chr','2Chron','2 దినవృత్తాంతములు','2 इतिहास'),
 'Proverbs': ('PRO','Pro','Prov','Pr','సామెతలు','नीतिवचन'),
 '1 Peter': ('1PE','1Pe','1Pet','1Pt','1 పేతురు','1 पतरस'),
 'John': ('JHN','Joh','John','Jn','యోహాను','यूहन्ना'),
 'Matthew': ('MAT','Mat','Matt','Mt','మత్తయి','मत्ती'),
 '1 Chronicles': ('1CH','1Ch','1Chr','1Chron','1 దినవృత్తాంతములు','1 इतिहास'),
}
REFERENCES = '''Genesis 13:15
Psalm 37:6
Deuteronomy 11:25
Jude 1:2
Genesis 27:28
Deuteronomy 11:24
Deuteronomy 28:9
Joshua 1:9
Haggai 2:23
Deuteronomy 15:6
2 Thessalonians 3:16
Jeremiah 15:21
Isaiah 54:10
Isaiah 30:19
Jeremiah 31:3
Genesis 15:1
Isaiah 65:24
Acts 18:10
Deuteronomy 31:23
Ruth 2:12
Psalm 91:10
Isaiah 43:4
Deuteronomy 8:7
Ezekiel 36:11
2 Chronicles 20:17
Jeremiah 31:17
Psalm 27:14
Acts 13:34
Psalm 89:28
Proverbs 3:10
Isaiah 41:12
Psalm 68:28
1 Peter 5:10
1 Peter 5:7
Isaiah 54:17
Isaiah 54:3
Acts 18:9
John 14:14
Matthew 4:19
Acts 13:33
Ezekiel 36:29
1 Chronicles 17:10'''.splitlines()
EXCERPTS = {'Matthew 7:7': 'Ask, and it shall be given you;',
 'Psalm 55:22': 'Cast thy burden upon the Lord, and he shall sustain thee.',
 'John 1:50': 'Thou shalt see greater things than these.',
 'Mark 5:34': 'Thy faith hath made thee whole;',
 'Psalm 20:4': 'Grant thee according to thine own heart, and fulfil all thy counsel.',
 'Exodus 33:14': 'And he said, My presence shall go with thee, and I will give thee rest.',
 'Isaiah 41:10': 'Fear thou not; for I am with thee.',
 'Psalm 37:4': 'And he shall give thee the desires of thine heart.',
 'Deuteronomy 7:13': 'And he will love thee, and bless thee, and multiply thee.',
 'Isaiah 41:13': 'Fear not; I will help thee.',
 'Matthew 28:20': 'I am with you alway, even unto the end of the world.',
 'Psalm 32:8': 'I will guide thee with mine eye.',
 'Proverbs 3:23': 'Then shalt thou walk in thy way safely.',
 'Joshua 1:5': 'I will be with thee: I will not fail thee, nor forsake thee.',
 '2 Chronicles 25:9': 'The Lord is able to give thee much more than this.',
 'Judges 6:16': 'Surely I will be with thee.',
 'Jeremiah 33:3': 'Call unto me, and I will answer thee.',
 'Isaiah 58:11': 'And the Lord shall guide thee continually.',
 'Deuteronomy 28:13': 'And the Lord shall make thee the head, and not the tail.',
 'Acts 18:10': 'For I am with thee, and no man shall set on thee to hurt thee.',
 '1 Chronicles 28:20': 'Be strong and of good courage, and do it.',
 'Isaiah 41:11': 'Behold, all they that were incensed against thee shall be ashamed and confounded.',
 'Psalm 91:15': 'He shall call upon me, and I will answer him.',
 'Hebrews 13:5': 'I will never leave thee, nor forsake thee.',
 'Psalm 65:11': 'Thou crownest the year with thy goodness; and thy paths drop fatness.',
 'Isaiah 54:17': 'No weapon that is formed against thee shall prosper.',
 'John 14:14': 'If ye shall ask any thing in my name, I will do it.',
 'Acts 18:9': 'Be not afraid, but speak, and hold not thy peace:',
 '1 Peter 5:7': 'Casting all your care upon him; for he careth for you.',
 'Psalm 91:4': 'He shall cover thee with his feathers, and under his wings shalt thou trust:',
 'Psalm 91:10': 'There shall no evil befall thee, neither shall any plague come nigh thy dwelling.',
 'Psalm 91:11': 'For he shall give his angels charge over thee, to keep thee in all thy ways.',
 'Psalm 37:3': 'Trust in the Lord, and do good; so shalt thou dwell in the land, and verily thou shalt be fed.',
 'Psalm 147:14': 'He maketh peace in thy borders, and filleth thee with the finest of the wheat.'}
REFERENCES = list(dict.fromkeys(REFERENCES + list(EXCERPTS)))
SOURCES = {'en':'eng-kjv','te':'tel2017','hi':'hin2017'}
ATTRIBUTION = {'en':'KJV (1769), eBible.org / Crosswire Bible Society. Public domain in the US.', 'te':'Telugu IRV 2019 © 2017, 2019 Bridge Connectivity Solutions. CC BY-SA 4.0. https://ebible.org/tel2017/copyright.htm', 'hi':'Hindi IRV 2019 © 2017, 2018, 2019 Bridge Connectivity Solutions. CC BY-SA 4.0. https://ebible.org/hin2017/copyright.htm'}

def norm(s): return re.sub(r'[^a-z0-9]','',s.lower())
ALIASES = {norm(alias):name for name, values in BOOKS.items() for alias in (name,*values[:-2])}
ALIASES.update({'psalms':'Psalm','jd':'Jude','jude':'Jude','2thes':'2 Thessalonians','1ptr':'1 Peter','eze':'Ezekiel','ezek':'Ezekiel','1chronicles':'1 Chronicles','2chronicles':'2 Chronicles'})

def parse_vpl(text):
    out = {}
    for line in text.splitlines():
        m = re.match(r'^\s*([\w .-]+?)\s+(\d+):(\d+)\s+(.+?)\s*$', line)
        if not m: continue
        name = ALIASES.get(norm(m[1]))
        if not name: continue
        ref = f'{name} {int(m[2])}:{int(m[3])}'
        value = m[4].strip()
        if ref in out and out[ref] != value: raise ValueError(f'Conflicting verses: {ref}')
        out[ref] = value
    return out

def load(lang, local):
    source = SOURCES[lang]
    url = f'https://ebible.org/Scriptures/{source}_vpl.zip'
    if local:
        data = Path(local).read_bytes()
    else:
        print(f'Downloading {lang}: {url}', flush=True)
        with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'BethanyPromiseBox/1.0'}),timeout=90) as response:
            data = response.read()
    if zipfile.is_zipfile(io.BytesIO(data)):
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            candidates = [n for n in archive.namelist() if n.lower().endswith(('.txt','.vpl','.vpltxt')) and not n.endswith('/')]
            parsed = []
            for n in candidates:
                try: parsed.append(parse_vpl(archive.read(n).decode('utf-8-sig')))
                except UnicodeDecodeError: pass
            if not parsed: raise ValueError(f'No readable VPL file in {lang} archive: {archive.namelist()}')
            return max(parsed,key=len)
    return parse_vpl(data.decode('utf-8-sig'))

def tokens(text):
    return list(re.finditer(r"[^\W_]+", text, re.UNICODE))

def source_excerpt(full, supplied):
    # Return only the matching words from the source, retaining source spelling.
    words = tokens(full)
    wanted = [m.group().casefold() for m in tokens(supplied)]
    actual = [m.group().casefold() for m in words]
    for i in range(len(actual)-len(wanted)+1):
        if actual[i:i+len(wanted)] == wanted:
            start, end = words[i].start(), words[i+len(wanted)-1].end()
            while end < len(full) and full[end] in '.,;:!?': end += 1
            return full[start:end]
    raise ValueError(f'Excerpt does not match source wording: {supplied!r} / {full!r}')

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--irv',action='store_true',help='Explicitly choose the openly licensed IRV editions, not BSI Old Version.')
    for l in SOURCES: p.add_argument('--'+l+'-file',help='Local copy of the corresponding eBible VPL ZIP or text file')
    p.add_argument('--apply-reviewed',action='store_true',help='Use manually reviewed Telugu/Hindi excerpts in scripture-review.json.')
    args=p.parse_args()
    if not args.irv: p.error('Specify --irv to choose the IRV editions for Telugu and Hindi.')
    if not Path('src').is_dir() or not Path('package.json').is_file(): p.error('Run from the promise-box project root (contains src and package.json).')
    data={l:load(l,getattr(args,l+'_file')) for l in SOURCES}
    missing=[f'{l}: {r}' for l,d in data.items() for r in REFERENCES if not d.get(r)]
    if missing: raise ValueError('Missing verses; no files written:\n'+'\n'.join(missing))
    review_path=Path('scripture-review.json')
    reviewed=json.loads(review_path.read_text(encoding='utf-8')) if args.apply_reviewed else {}
    review={}
    rows=[]
    for i,ref in enumerate(REFERENCES,1):
        book,number=ref.rsplit(' ',1)
        full_en=data['en'][ref]
        english=source_excerpt(full_en,EXCERPTS[ref]) if ref in EXCERPTS else full_en
        shortened=[m.group().casefold() for m in tokens(english)] != [m.group().casefold() for m in tokens(full_en)]
        row={'id':i,'reference':ref,'text':english,'translations':{}}
        if shortened:
            review[ref]={'english_excerpt':english,'english_full':full_en,'te_full':data['te'][ref],'hi_full':data['hi'][ref],'te_excerpt':'','hi_excerpt':''}
        for l,index,script in [('te',-2,r'[\u0c00-\u0c7f]'),('hi',-1,r'[\u0900-\u097f]')]:
            text=data[l][ref]
            if not re.search(script,text): raise ValueError(f'Wrong script: {l} {ref}')
            if shortened and args.apply_reviewed:
                excerpt=reviewed.get(ref,{}).get(l+'_excerpt','').strip()
                if not excerpt or excerpt not in text:
                    raise ValueError(f'{ref} {l}: enter a contiguous exact excerpt from the source in scripture-review.json')
                text=excerpt
            row['translations'][l]={'reference':BOOKS[book][index]+' '+number,'text':text,'edition':'IRV 2019'+(' (excerpt)' if shortened and args.apply_reviewed else ' (full verse)' if shortened else '')}
        rows.append(row)
    assert len(rows)==70 and len(set(REFERENCES))==70, len(rows)
    if not args.apply_reviewed:
        if not review_path.exists():
            review_path.write_text(json.dumps(review,ensure_ascii=False,indent=2),encoding='utf-8')
        print(f'Review file: {review_path} ({len(review)} shortened passages). Telugu/Hindi remain full verses until reviewed.')
    target=Path('src/data/promises.ts');target.parent.mkdir(parents=True,exist_ok=True)
    if target.exists():
        backup=target.with_suffix('.demo-backup.ts.txt')
        if not backup.exists(): backup.write_bytes(target.read_bytes())
    target.write_text('// Source verses and excerpts; not machine-translated. See scripture-review.json for excerpt review.\n// '+ '\n// '.join(ATTRIBUTION.values())+'\nexport const promises = '+json.dumps(rows,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    Path('SCRIPTURE-LICENSES.txt').write_text('\n\n'.join(ATTRIBUTION.values())+'\nLicense: https://creativecommons.org/licenses/by-sa/4.0/\n',encoding='utf-8')
    print('Wrote 70 cards / 210 verse texts to src/data/promises.ts. Review against the source before publication.')

if __name__=='__main__':
    try: main()
    except Exception as exc: sys.exit(str(exc))
