import io,os,re,sys,time,urllib.request,xml.etree.ElementTree as E,pyarrow.parquet as pq,pyarrow as pa,concurrent.futures as F
B='https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/';W,S,E_,N=-122.84,45.425,-122.47,45.655
def get(u,r=None):
    for i in range(4):
        try:
            q=urllib.request.Request(B+u,headers={'Range':r} if r else {});return urllib.request.urlopen(q,timeout=50).read()
        except Exception as e:
            if i==3: raise
            time.sleep(1)
x=E.fromstring(get('?list-type=2&prefix=release/2026-12-16.0/theme=places/type=place/'));ns={'s':x.tag.split('}')[0][1:]}
files=[(c.find('s:Key',ns).text,int(c.find('s:Size',ns).text)) for c in x.findall('s:Contents',ns)];print(len(files),sum(s for _,s in files)/1e9,'GB')
class H(io.RawIOBase):
    def __init__(s,k,n):s.k,s.n,s.p=k,n,0
    def readable(s):return True
    def seekable(s):return True
    def tell(s):return s.p
    def seek(s,o,w=0):s.p=o if w==0 else s.p+o if w==1 else s.n+o;return s.p
    def read(s,n=-1):
        if n<0:n=s.n-s.p
        if n==0:return b''
        d=get(s.k,f'bytes={s.p}-{min(s.n,s.p+n)-1}');s.p+=len(d);return d
    def readinto(s,b):d=s.read(len(b));b[:len(d)]=d;return len(d)
def scan(f):
    pf=pq.ParquetFile(io.BufferedReader(H(*f),1<<20));m=pf.metadata;ix={m.schema.column(i).path:i for i in range(m.num_columns)};out=[]
    for g in range(m.num_row_groups):
        r=m.row_group(g);st=lambda c:r.column(ix['bbox.'+c]).statistics
        if st('xmin').min<=E_ and st('xmax').max>=W and st('ymin').min<=N and st('ymax').max>=S: out.append((f,g))
    return out,pf.schema_arrow.names
with F.ThreadPoolExecutor(8) as p: R=list(p.map(scan,files))
hits=[h for r,_ in R for h in r];print(R[0][1]);print('row groups',len(hits))
want=[c for c in ('id','bbox','names','basic_category','taxonomy','confidence','operating_status','addresses','websites','sources') if c in R[0][1]]
def rd(h):
    t=pq.ParquetFile(io.BufferedReader(H(*h[0]),1<<20)).read_row_group(h[1],columns=want);b=t['bbox'].combine_chunks();import pyarrow.compute as c
    X,Y=b.field('xmin'),b.field('ymin');return t.filter(c.and_(c.and_(c.greater(X,W),c.less(X,E_)),c.and_(c.greater(Y,S),c.less(Y,N))))
with F.ThreadPoolExecutor(6) as p: T=pa.concat_tables(list(p.map(rd,hits)))
pq.write_table(T,'pdx.parquet');print(T.num_rows)
