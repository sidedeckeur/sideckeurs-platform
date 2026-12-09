#!/usr/bin/env python3
import json
import socket
import sys

LIMIT=8*1024*1024

def request(path, req):
    with socket.socket(socket.AF_UNIX,socket.SOCK_STREAM) as s:
        s.settimeout(65)
        s.connect(path)
        s.sendall(json.dumps(req,separators=(',',':')).encode()+b'\n')
        with s.makefile('rb') as f:
            raw=f.readline(LIMIT+1)
    if len(raw)>LIMIT or not raw.endswith(b'\n'):
        raise RuntimeError('invalid broker response')
    result=json.loads(raw)
    if not isinstance(result,dict) or result.get('ok') is not True:
        raise RuntimeError('broker denied or failed')
    return result

if __name__=='__main__':
    try:
        path,op,*args=sys.argv[1:]
        if op=='list' and not args:
            result=request(path,{'op':'list'})
            print(json.dumps(result['names']))
        elif op=='put' and len(args)==1:
            request(path,{'op':'put','name':args[0]})
        else:
            raise RuntimeError('invalid command')
    except Exception:
        sys.exit('ledger broker request failed')
