"""One local presentation, built only from Stoneflow's reviewed public export."""
from pathlib import Path
import argparse
import base64
import gzip
import json
import sys

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from tools.export_public_site import generate

# Keep document-local links and downloads inside the existing page. The parent
# handles only known HTML documents, never messages, files or arbitrary URLs.
ROUTER=r"""<script>
(()=>{
  const names=new Set(__NAMES__);
  document.addEventListener('click',event=>{
    if(event.defaultPrevented)return;
    const link=event.target.closest('a[href]');
    if(!link||link.hasAttribute('download'))return;
    const href=link.getAttribute('href').replace(/^\.\//,'');
    if(href.startsWith('#')){
      event.preventDefault();location.hash=href;
      return;
    }
    const i=href.indexOf('#'),name=i<0?href:href.slice(0,i);
    if(!names.has(name))return;
    event.preventDefault();
    parent.postMessage({type:'sf-offline',name,anchor:i<0?'':href.slice(i)},'*');
  });
})();
</script>"""

FRAME=r"""<!doctype html>
<html lang="zh-CN"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="connect-src 'none';object-src 'none';frame-src blob:;base-uri 'none'">
<title>穿石 · ALPHA R1 | 离线汇报</title>
<style>
html,body{height:100%;margin:0;background:#f4f1ea;color:#183c39}
iframe{border:0;display:block;height:100%;width:100%}
main{max-width:600px;padding:10vh 6vw;margin:auto;font:17px/1.8 system-ui,sans-serif}
h1{font:600 36px/1.3 "Songti SC",serif}
small{letter-spacing:2px;color:#926638}
[hidden]{display:none}
</style></head>
<body>
<main id="notice"><small>穿石　 STONEFLOW　 /　 ALPHA R1</small>
<h1>美股多策略组合</h1>
<p id="hint">请保存文件到电脑，用 Chrome、Edge 或 Safari 浏览器打开。聊天软件的文件预览可能无法播放互动汇报。</p>
</main>
<iframe id="view" title="穿石实验室 · 离线互动汇报" allow="fullscreen" allowfullscreen hidden></iframe>
<script id="pages" type="application/json">__PAGES__</script>
<script>
(()=>{
  const files=JSON.parse(document.querySelector('#pages').textContent),cache=new Map();
  const frame=document.querySelector('#view'),notice=document.querySelector('#notice');
  let generation=0;
  async function show(name,anchor){
    if(name==='index.html')name='alpha.html';
    if(typeof name!=='string'||!Object.prototype.hasOwnProperty.call(files,name)||
       typeof anchor!=='string'||anchor.length>1600||(anchor&&!anchor.startsWith('#')))return;
    const count=++generation;
    try{
      if(!cache.has(name)){
        const raw=Uint8Array.from(atob(files[name]),c=>c.charCodeAt(0));
        const html=await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
        cache.set(name,URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'})));
      }
      if(count!==generation)return;
      frame.src=cache.get(name)+anchor;
    }catch{
      notice.hidden=false;frame.hidden=true;
      document.querySelector('#hint').textContent='当前预览无法运行互动汇报。请保存文件，用新版 Chrome 或 Edge 打开。';
    }
  }
  window.addEventListener('message',e=>{
    if(e.source===frame.contentWindow&&e.data?.type==='sf-offline')show(e.data.name,e.data.anchor);
  });
  frame.addEventListener('load',()=>{
    if(!frame.src.startsWith('blob:'))return;
    notice.hidden=true;frame.hidden=false;frame.focus();
    frame.contentWindow.focus();
  });
  show('portfolio.html','#present');
})();
</script></body></html>
"""


def build():
    public=generate()
    names=sorted(key for key in public if key.endswith('.html'))
    router=ROUTER.replace('__NAMES__',json.dumps(names)).encode()
    result={}
    for name in names:
        if name=='index.html':
            assert public[name]==public['alpha.html']
            continue
        data=public[name]
        if b'</head>' not in data:raise ValueError(name)
        # A file copy has no access to the presenter's desktop service.
        if name=='strategies.html':
            data=data.replace(b"const localOrigin='http://127.0.0.1:8766';",b"const localOrigin='offline:';")
            data=data.replace(b"const hosted=location.origin==='https://stoneflow-alpha.pkucoecourse.chatgpt.site';",b"const hosted=false;")
        page=data.replace(b'</head>',router+b'</head>',1)
        packed=base64.b64encode(gzip.compress(page,compresslevel=9,mtime=0)).decode()
        assert gzip.decompress(base64.b64decode(packed))==page
        result[name]=packed
    return FRAME.replace('__PAGES__',json.dumps(result,separators=(',',':')))


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output',type=Path)
    parser.add_argument('--monthly',action='store_true',help='直接打开月末定期复核')
    args=parser.parse_args()
    path=args.output
    text=build()
    if args.monthly:
        text=text.replace("show('portfolio.html','#present');",
                          "show('strategies.html','#project=alpha_r1&tab=evolve&via=story&demo=monthly');",1)
    path.write_text(text,encoding='utf-8')
    print('Verified portable presentation',path.name,path.stat().st_size)
