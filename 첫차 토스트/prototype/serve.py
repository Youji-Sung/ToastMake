"""《첫차 토스트》 조리 시제품 로컬 서버.

    python serve.py            # http://127.0.0.1:8765/prototype/ 를 연다
    python serve.py --lan      # 같은 와이파이의 태블릿에서 접속(터치 측정용)
    python serve.py --port 9000 --no-browser

'첫차 토스트' 폴더 전체를 정적으로 제공하고(data/ 는 읽기만),
POST /log 로 받은 행을 prototype/logs/<표>.csv 에 덧붙인다.
"""
import argparse, csv, io, json, socket, sys, webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Lock

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
LOGS = HERE / 'logs'
TABLES = {'actions', 'cook', 'orders', 'days', 'rush_actions', 'rush_guests', 'rush_runs',
          'queue_actions', 'queue_cook', 'queue_orders', 'queue_days', 'queue_runs', 'eval'}
lock = Lock()


def target_file(table, header):
    """같은 열 구성의 파일에 덧붙인다. 열이 바뀌었으면 새 파일로."""
    LOGS.mkdir(exist_ok=True)
    n = 0
    while True:
        p = LOGS / (f'{table}.csv' if n == 0 else f'{table}-{n}.csv')
        if not p.exists():
            return p, True
        with p.open(encoding='utf-8-sig', newline='') as f:
            first = next(csv.reader(f), None)
        if first == header:
            return p, False
        n += 1


class Handler(SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def end_headers(self):
        self.send_header('Cache-Control', 'private, max-age=3600' if self.path.endswith('.webp') else 'no-store')
        super().end_headers()

    def log_message(self, fmt, *args):
        if self.command == 'POST':
            return
        super().log_message(fmt, *args)

    def do_POST(self):
        if self.path != '/log':
            self.send_error(404)
            return
        try:
            n = int(self.headers.get('Content-Length', 0))
            body = json.loads(self.rfile.read(n).decode('utf-8'))
            table, header, rows = body['table'], body['header'], body['rows']
            if table not in TABLES or not isinstance(rows, list):
                raise ValueError('table')
            with lock:
                path, new = target_file(table, header)
                buf = io.StringIO()
                w = csv.writer(buf, lineterminator='\r\n')
                if new:
                    w.writerow(header)
                w.writerows(rows)
                with path.open('a', encoding='utf-8-sig' if new else 'utf-8', newline='') as f:
                    f.write(buf.getvalue())
            out = json.dumps({'ok': True, 'file': path.name}).encode()
            self.send_response(200)
        except Exception as e:  # noqa: BLE001
            out = json.dumps({'ok': False, 'err': str(e)}).encode()
            self.send_response(400)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(out)))
        self.end_headers()
        self.wfile.write(out)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--port', type=int, default=8765)
    ap.add_argument('--lan', action='store_true', help='모든 네트워크 주소에서 접속 허용')
    ap.add_argument('--no-browser', action='store_true')
    a = ap.parse_args()
    host = '0.0.0.0' if a.lan else '127.0.0.1'
    srv = ThreadingHTTPServer((host, a.port), partial(Handler, directory=str(ROOT)))
    url = f'http://127.0.0.1:{a.port}/prototype/'
    print('시제품:', url)
    if a.lan:
        try:
            ip = socket.gethostbyname(socket.gethostname())
            print('태블릿:', f'http://{ip}:{a.port}/prototype/')
        except OSError:
            pass
    print('기록 폴더:', LOGS)
    if not a.no_browser:
        webbrowser.open(url)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    sys.exit(main())
