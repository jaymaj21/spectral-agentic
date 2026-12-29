"""Independent raw scanline oracle for safe re-encoded preview PNGs."""
import base64, hashlib, struct, zlib
def png_parts(data):
    assert data[:8]==b'\x89PNG\r\n\x1a\n'
    pos=8;parts=[]
    while pos<len(data):
        n=struct.unpack_from('>I',data,pos)[0]
        t=data[pos+4:pos+8];body=data[pos+8:pos+8+n]
        assert len(body)==n
        assert zlib.crc32(t+body)&0xffffffff==struct.unpack_from('>I',data,pos+8+n)[0]
        parts.append((t,body));pos+=n+12
    assert pos==len(data) and parts[0][0]==b'IHDR' and parts[-1]==(b'IEND',b'')
    return parts
def scanlines(parts):
    return zlib.decompress(b''.join(body for t,body in parts if t==b'IDAT'))
def audit_preview(original_src,preview,original_hash):
    assert original_src.startswith('data:image/png;base64,')
    raw=base64.b64decode(original_src.split(',',1)[1],validate=True)
    encoded=base64.b64decode(preview['pngBase64'],validate=True)
    assert preview['state']=='raster' and preview['mime']=='image/png'
    assert preview['sourceHash']==original_hash
    assert preview['previewHash']==hashlib.sha256(encoded).hexdigest()
    assert preview['encodedBytes']==len(encoded)
    a,b=png_parts(raw),png_parts(encoded)
    assert [t for t,_ in b]==[b'IHDR',b'IDAT',b'IEND']
    assert a[0]==b[0] and scanlines(a)==scanlines(b)
    w,h=struct.unpack_from('>II',a[0][1],0)
    assert (w,h)==(preview['width'],preview['height'])
    return w*h
