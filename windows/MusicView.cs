using System;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Text.RegularExpressions;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Web.WebView2.Core;

class LibraryView:Form {
    const string MusicSite="https://open.spotify.com", Liked="/collection/tracks";
    WebView2 view=new WebView2();
    string reader;
    static void Send(string data){Console.WriteLine(data);Console.Out.Flush();}
    [STAThread] static void Main(){
        Console.SetIn(new StreamReader(Console.OpenStandardInput(),new UTF8Encoding(false)));
        Console.SetOut(new StreamWriter(Console.OpenStandardOutput(),new UTF8Encoding(false)){AutoFlush=true});
        Application.EnableVisualStyles();
        Application.Run(new LibraryView());
    }
    LibraryView(){
        Icon=new System.Drawing.Icon(typeof(LibraryView).Assembly.GetManifestResourceStream("SpotifyLogin.ico"),32,32);
        ShowInTaskbar=true;Width=1420; Height=900; StartPosition=FormStartPosition.CenterScreen;
        Text="Spoty"; view.Dock=DockStyle.Fill;Controls.Add(view);
        Shown+=async (sender,e)=>{
            try{await Run();}catch{Send("{\"failed\":true}");}
            Close();
        };
    }
    async Task Run(){
        reader=Encoding.UTF8.GetString(Convert.FromBase64String(await Task.Run(()=>Console.ReadLine())));
        var dir=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Spoty","MusicView");
        var env=await CoreWebView2Environment.CreateAsync(null,dir);
        var options=env.CreateCoreWebView2ControllerOptions();
        options.IsInPrivateModeEnabled=true;
        await view.EnsureCoreWebView2Async(env,options);
        var web=view.CoreWebView2;
        web.Settings.IsWebMessageEnabled=false;
        web.Settings.AreHostObjectsAllowed=false;
        web.Settings.IsPasswordAutosaveEnabled=false;
        web.Settings.IsGeneralAutofillEnabled=false;
        web.NewWindowRequested+=(s,e)=>e.Handled=true;
        web.DownloadStarting+=(s,e)=>e.Cancel=true;
        web.PermissionRequested+=(s,e)=>e.State=CoreWebView2PermissionState.Deny;
        web.NavigationStarting+=(s,e)=>{
            var u=new Uri(e.Uri);
            if(u.Scheme!="https"||!u.IsDefaultPort||!(u.Host=="spotify.com"||u.Host.EndsWith(".spotify.com",StringComparison.Ordinal)))e.Cancel=true;
            else Text="Spoty  ·  "+u.Host;
        };
        web.Navigate("https://accounts.spotify.com/login?continue="+Uri.EscapeDataString(MusicSite+Liked));
        Send("{\"ready\":true}");
        bool reading=false;
        string route=Liked;
        while(true){
            var line=await Task.Run(()=>Console.ReadLine());
            if(line==null||line=="close")return;
            if(line.StartsWith("go ") && reading){
                route=line.Substring(3);
                if(!Regex.IsMatch(route,@"^/(collection(/(tracks|albums|artists|playlists))?|playlist/[a-zA-Z0-9]{22})$"))return;
                if(route==Liked || route=="/collection" && new Uri(web.Source).AbsolutePath.EndsWith("/collection"))web.Reload();
                else if(route!="/collection")web.Navigate(MusicSite+route);
                Send("{}"); continue;
            }
            if(line!="read"||!web.Source.StartsWith(MusicSite+"/",StringComparison.Ordinal)){Send("{}");continue;}
            string path=Regex.Replace(new Uri(web.Source).AbsolutePath,@"^/intl-[a-z-]+/","/").TrimEnd('/');
            if(!reading && path!=Liked){Send("{}");continue;}
            bool side=route=="/collection";
            if(path!=route && !side){Send("{\"view\":\"other\"}");continue;}
            string data="null";
            try{
                data=await web.ExecuteScriptAsync("(()=>{if(location.origin!=='https://open.spotify.com')return null;const labShelf="+(side?"true":"false")+";return ("+reader.Trim()+"\n)})()");
            }catch(System.Runtime.InteropServices.COMException){}
            if(!reading && (data.Contains("\"rows\":[{") || data.Contains("\"signed\":true"))){
                reading=true;
                Opacity=0;Enabled=false;ShowInTaskbar=false;
            }
            Send("{\"entered\":"+(reading?"true":"false")+",\"view\":\""+(side?"sidebar":"page")+"\",\"snapshot\":"+data+"}");
        }
    }
}
