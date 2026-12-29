"""Independent Python scalar/UTF-16 logical EOL coordinate oracle.
The Tcl driver runs pure targetOffset only, no widget or file mutation.
"""
from pathlib import Path
import json, os, random, subprocess
rng=random.Random(782)
driver=Path(__file__).with_name('test_sip_tk_coordinate_driver.tcl')
texts=['', '000', '001', '1e2', 'a\n', '\n\n', 'é🦉\t  \n𐀀b', '0123456789🦉x']
alphabet=['a','0','9','é','𐀀','中','🦉','\t',' ','\n','&']
for _ in range(128):
    texts.append(''.join(rng.choice(alphabet) for _ in range(rng.randrange(1,40))))
# Tcl8.6 counts UTF-16 units internally; test runtime directly to select.
p=subprocess.run([os.environ.get('TCLSH','tclsh')],input='puts [string length [encoding convertfrom utf-8 [binary decode hex f09fa689]]]\n',text=True,capture_output=True,check=True)
supp=int(p.stdout.strip())
assert supp in (1,2)
units=lambda t: len(t.encode('utf-16-le'))//2 if supp==2 else len(t)
cases=[]
for text in texts:
    disk=text.replace('\n',rng.choice(['\n','\r\n','\r'])).encode()
    if rng.randrange(2):disk=b'\xef\xbb\xbf'+disk
    start=0
    for line, t in enumerate(text.split('\n'),1):
        for col in range(len(t)+1):
            for aff in ('before-rich','after-rich'):
                offset=start+units(t[:col])
                for target in ({'kind':'source','line':line,'column':col,'affinity':aff},
                               {'kind':'index','space':'source','index':f'{line}.{col}','affinity':aff}):
                    cases.append((disk,target,f'{offset} {aff} {{}}'))
        cases.append((disk,{'kind':'index','space':'source','index':f'{line}.end','affinity':'after-rich'},f'{start+units(t)} after-rich {{}}'))
        start+=units(t)+1
    cases.append((disk,{'kind':'index','space':'source','index':'end','affinity':'before-rich'},f'{units(text)} before-rich {{}}'))
    cases.append((disk,{'kind':'editor-edge','at':'end'},f'{units(text)} after-rich end'))
inp=''.join(f'{disk.hex()} {json.dumps(t,separators=(",",":")).encode().hex()}\n' for disk,t,_ in cases)
p=subprocess.run([os.environ.get('TCLSH','tclsh'),str(driver)],input=inp,text=True,capture_output=True,check=True,timeout=90)
actual=p.stdout.splitlines()
assert len(actual)==len(cases),p.stderr
for i,((disk,t,e),a) in enumerate(zip(cases,actual)):
    assert a==e,(i,disk.hex(),t,a,e)
print(f"Independent Python/Tcl Tk source coordinate audit: {len(cases)} exact scalar/index/edge offsets; mixed LF/CRLF/CR/BOM and astral, no GUI claim.")
