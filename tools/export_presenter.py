"""Build a portable Mac classroom copy without credentials, research notes or counters."""
import argparse
import re
from pathlib import Path
import sys
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from review_presenter import FILES
from tools.export_public_site import generate

START='启动穿石AI汇报.command'
PREFIX='Stoneflow-AI/'


def assets():
    public=generate()
    if set(public)!=FILES:
        raise ValueError('Check presenter allowlist against current site')
    files={'public/'+key:value for key,value in public.items()}
    for source in ('review_presenter.py','strategy_reviewer.py',START,'docs/现场AI复核.md','docs/穿石AI接入指南.html'):
        path=ROOT/source
        if path.is_symlink():
            raise ValueError('Unexpected symlink in source')
        files[path.name]=path.read_bytes()
    for filename,body in files.items():
        if re.search(rb'sk-[A-Za-z0-9_.-]{16,}|-----BEGIN [A-Z ]*PRIVATE KEY|github_pat_|'
                     rb'/Users/|/private/tmp/|gh[pousr]_[a-zA-Z0-9]{25}|Bearer [a-zA-Z0-9_-]{20}',body):
            raise ValueError('Unexpected credential or local path in '+filename)
    return files


def publish(path):
    files=assets()
    path.parent.mkdir(parents=True,exist_ok=True)
    with ZipFile(path,'w',compression=ZIP_DEFLATED,compresslevel=9) as archive:
        for filename,body in sorted(files.items()):
            info=ZipInfo(PREFIX+filename)
            info.create_system=3
            info.external_attr=(0o100755 if filename==START else 0o100644)<<16
            archive.writestr(info,body,compress_type=ZIP_DEFLATED,compresslevel=9)
    with ZipFile(path) as archive:
        if archive.testzip() is not None or set(archive.namelist())!={PREFIX+k for k in files}:
            raise ValueError('Malformed package')
        if not (archive.getinfo(PREFIX+START).external_attr>>16)&0o100:
            raise ValueError('Presenter cannot launch')
        if any(archive.read(PREFIX+k)!=body for k,body in files.items()):
            raise ValueError('Archive mismatch')
    print(f'Checked {len(files)} package files ({path.stat().st_size} bytes)')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('destination',type=Path)
    publish(parser.parse_args().destination)
