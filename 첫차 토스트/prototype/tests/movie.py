"""Mux the matching Playwright recording and game output without replacing its soundtrack."""
from pathlib import Path
import imageio_ffmpeg, json, tempfile, subprocess
work=Path(tempfile.gettempdir())/'toast-live'
video,offset,total=json.loads((work/'capture.json').read_text())
ff=imageio_ffmpeg.get_ffmpeg_exe()
movie=Path('review/sale-3days/live.mp4')
subprocess.run([ff,'-loglevel','error','-y','-i',video,'-itsoffset',str(offset),'-i',str(work/'mix.webm'),
                '-map','0:v','-map','1:a','-c:v','libx264','-threads','4','-crf','26','-preset','fast','-pix_fmt','yuv420p',
                '-c:a','aac','-b:a','112k','-movflags','+faststart',str(movie)],check=True)
info=subprocess.run([ff,'-hide_banner','-i',str(movie),'-vn','-af','volumedetect','-f','null','-'],capture_output=True,check=True)
print('\n'.join(l for l in info.stderr.decode(errors='replace').splitlines() if any(k in l for k in ('Duration:','Audio:','Video:','_volume:'))))
