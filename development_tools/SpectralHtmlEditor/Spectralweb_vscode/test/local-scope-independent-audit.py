"""Independent lxml DOM + Python source byte comparison (not graphical renderer)."""
from lxml import html, etree
from pathlib import Path
from tempfile import TemporaryDirectory
from subprocess import run
here = Path(__file__).resolve().parent
with TemporaryDirectory(prefix='spectral-scope-independent-') as temp:
    out = Path(temp)
    run(['node', str(here/'emit-local-scope-fixture.cjs'), str(out)], check=True)
    b = html.fragment_fromstring((out/'before.html').read_text(), create_parent=True)
    a = html.fragment_fromstring((out/'after.html').read_text(), create_parent=True)
    notes = lambda root: root.xpath('.//button[contains(concat(" ",normalize-space(@class)," ")," note-button ")]')
    svgs = lambda root: root.xpath('.//*[local-name()="svg"]')
    ser = lambda e: etree.tostring(e, encoding='utf-8', method='html', with_tail=False)
    assert len(notes(b)) == len(notes(a)) == 24 and list(map(ser, notes(b))) == list(map(ser, notes(a)))
    assert len(svgs(b)) == len(svgs(a)) == 21 and list(map(ser, svgs(b))) == list(map(ser, svgs(a)))
    ids = lambda t: [(x.tag, x.attrib['id'], dict(x.attrib)) for x in t.xpath('.//*[@id]')]
    assert ids(b) == ids(a)
    for id_, marker in [('L4','/*A*/ '),('L5','/*B*/ ')]:
        old = b.xpath('.//*[@id=$q]',q=id_)[0]; new = a.xpath('.//*[@id=$q]',q=id_)[0]
        assert new.text_content().count(marker) == 1
        assert new.text_content().replace(marker,'',1) == old.text_content()
    for e in b.xpath('.//*[contains(concat(" ",normalize-space(@class)," ")," kd-line ")][@id]'):
        if e.attrib['id'] not in ('L4','L5'):
            other = a.xpath('.//*[@id=$q]',q=e.attrib['id'])[0]
            assert ser(e) == ser(other), e.attrib['id']
    source = (here.parents[2]/'kdtree.js').read_bytes().decode('utf-8')
    lines = source.splitlines(keepends=True)
    for i, marker in [(3,'/*A*/ '),(4,'/*B*/ ')]:
        lines[i] = lines[i][:3] + marker + lines[i][3:]
    assert ''.join(lines).encode('utf-8') == (out/'after.js').read_bytes()
print('Independent lxml: 24/24 note subtrees, 21/21 SVGs, ordered IDs/attributes; only L4/L5 changed. Independent exact Python Unicode/CRLF source byte splice agrees.')
