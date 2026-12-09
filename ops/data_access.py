#!/usr/bin/env python3
"""Read/prune app data as its owner, never as root. Fixed filename grammar."""
import os, sys, stat, re, json, time
from pathlib import PurePosixPath
MARKER = re.compile(r'deleted-[a-f0-9]{64}\Z')
BACKUP = re.compile(r'backup-\d{13}\.json\Z')
OLD = re.compile(r'local-data\.json\.(?:previous|corrupt-\d+|before-restore-\d+)\Z')
BASE = {'local-data.json','local-data.json.previous','card-catalog.json'}
LIMIT = 128*1024*1024

def folder(name, parent=None):
    fd=os.open(name, os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW, dir_fd=parent)
    st=os.fstat(fd)
    if st.st_uid!=os.getuid() or st.st_mode&0o077:
        os.close(fd); raise ValueError('unsafe directory')
    return fd

def get_file(fd,name):
    f=os.open(name,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK,dir_fd=fd)
    try:
        st=os.fstat(f)
        if not stat.S_ISREG(st.st_mode) or st.st_uid!=os.getuid() or st.st_mode&0o077 or st.st_nlink!=1 or st.st_size>LIMIT:
            raise ValueError('unsafe file')
        with os.fdopen(f,'rb',closefd=False) as stream:
            data=stream.read(LIMIT+1)
        if len(data)>LIMIT: raise ValueError('file too large')
        return data,st
    finally: os.close(f)

def read(root, name):
    if name in BASE: return get_file(root,name)
    parts=PurePosixPath(name).parts
    if len(parts)!=2 or '/'.join(parts)!=name: raise ValueError('invalid path')
    parent,leaf=parts
    if not ((parent=='local-backups' and BACKUP.fullmatch(leaf)) or (parent=='ledger' and MARKER.fullmatch(leaf))): raise ValueError('invalid path')
    fd=folder(parent,root)
    try: return get_file(fd,leaf)
    finally: os.close(fd)

def ledger(root):
    fd=folder('ledger',root)
    try:
        out={}
        for name in os.listdir(fd):
            if not MARKER.fullmatch(name): raise ValueError('invalid marker name')
            data,st=get_file(fd,name)
            if data!=b'sideckeurs-deletion-v1\n': raise ValueError('invalid marker content')
            out[name]=st.st_mtime
        return out
    finally: os.close(fd)

def inventory(root):
    names=['local-data.json','card-catalog.json']
    if 'local-data.json.previous' in os.listdir(root): names.append('local-data.json.previous')
    fd=folder('local-backups',root)
    try: names.extend('local-backups/'+n for n in sorted(os.listdir(fd)) if BACKUP.fullmatch(n))
    finally: os.close(fd)
    names.extend('ledger/'+n for n in sorted(ledger(root)))
    return names

def prune(root):
    cutoff=time.time()-30*86400
    fd=folder('local-backups',root)
    try:
        for d,pattern in [(fd,BACKUP),(root,OLD)]:
            for n in os.listdir(d):
                if not pattern.fullmatch(n): continue
                try:
                    st=os.stat(n,dir_fd=d,follow_symlinks=False)
                    if stat.S_ISREG(st.st_mode) and st.st_uid==os.getuid() and st.st_mtime<cutoff: os.unlink(n,dir_fd=d)
                except FileNotFoundError: pass
    finally: os.close(fd)

def main():
    if os.getuid()==0: raise ValueError('must not run as root')
    path,op,*args=sys.argv[1:]
    if not os.path.isabs(path): raise ValueError('absolute data path required')
    root=folder(path)
    try:
        if op=='read' and len(args)==1: sys.stdout.buffer.write(read(root,args[0])[0])
        elif op=='inventory' and not args: print(json.dumps(inventory(root)))
        elif op=='ledger' and not args: print(json.dumps(ledger(root)))
        elif op=='prune' and not args: prune(root)
        else: raise ValueError('invalid operation')
    finally: os.close(root)

if __name__=='__main__':
    try: main()
    except Exception: sys.exit('application data access failed')
