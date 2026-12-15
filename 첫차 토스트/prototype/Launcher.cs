﻿using System;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using System.Diagnostics;
using System.Collections.Generic;

class Toast {
    static readonly Dictionary<string,string> Files = new Dictionary<string,string>();
    static readonly Dictionary<string,string> Mime = new Dictionary<string,string> {
        {".html","text/html"}, {".css","text/css"}, {".js","text/javascript"},
        {".json","application/json"}, {".webp","image/webp"}
    };
    static void Reply(object connection) {
        using (var client = (TcpClient) connection) {
            try {
                client.ReceiveTimeout=3500;
                var stream=client.GetStream();
                var input=new StreamReader(stream,Encoding.ASCII);
                var request=(input.ReadLine()??"").Split(' ');
                if(request.Length<2)return;
                var path=request[1].Split('?')[0];
                if(path=="/prototype/")path+="index.html";
                string file;
                bool ok=request[0]=="GET" && Files.TryGetValue(path,out file);
                var content=ok?File.ReadAllBytes(Files[path]):new byte[0];
                var head="HTTP/1.1 "+(ok?"200 OK":"404 Not Found")+"\r\nConnection: close\r\nContent-Length: "+content.Length+"\r\n";
                if(ok)head+="Content-Type: "+Mime[Path.GetExtension(path)]+"\r\nCache-Control: "+(path.EndsWith(".webp")?"private,max-age=3600":"no-store")+"\r\n";
                var data=Encoding.ASCII.GetBytes(head+"\r\n");
                stream.Write(data,0,data.Length);
                stream.Write(content,0,content.Length);
            } catch(IOException) {}
        }
    }
    static void Main(string[] args) {
        var root=AppDomain.CurrentDomain.BaseDirectory;
        foreach(var folder in new[]{"prototype","data"})
            foreach(var file in Directory.GetFiles(Path.Combine(root,folder),"*",SearchOption.AllDirectories))
                if(Mime.ContainsKey(Path.GetExtension(file))) Files["/"+file.Substring(root.Length).Replace('\\','/')]=file;
        const string url="http://127.0.0.1:8765/prototype/";
        var server=new TcpListener(IPAddress.Loopback,8765);
        bool active=false;
        try{server.Start();active=true;}
        catch(SocketException){
            try{
                using(var web=new WebClient()){
                    web.Proxy=null;
                    if(!web.DownloadString(url).Contains("src/app.js") || !web.DownloadString(url+"src/app.js").Contains("ui/storage.js"))throw new IOException();
                }
            }catch(Exception){
                Console.WriteLine("8765 포트가 사용 중입니다. 기존 프로그램을 닫고 다시 실행하세요. Enter로 종료합니다.");
                Console.ReadLine();return;
            }
        }
        Console.WriteLine(url);
        if(args.Length==0)Process.Start(url);
        if(!active){Console.WriteLine("기존 서버를 사용합니다.");return;}
        Console.WriteLine("저장하려면 먼저 게임 탭을 닫으세요. 이 창에서 Enter를 누르면 종료됩니다.");
        new Thread(()=>{Console.ReadLine();server.Stop();}){IsBackground=true}.Start();
        try{while(true)ThreadPool.QueueUserWorkItem(Reply,server.AcceptTcpClient());}
        catch(SocketException){}catch(ObjectDisposedException){}
    }
}
