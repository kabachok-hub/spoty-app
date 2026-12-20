param([Parameter(Mandatory)][string]$Sdk,[Parameter(Mandatory)][string]$Destination)
$ErrorActionPreference='Stop'
$dir=Join-Path $Destination 'music-view'
New-Item -ItemType Directory -Force $dir|Out-Null
foreach($name in 'Core','WinForms'){
    Copy-Item "$Sdk/lib/net462/Microsoft.Web.WebView2.$name.dll" $dir -Force
}
Copy-Item "$Sdk/runtimes/win-x64/native/WebView2Loader.dll" $dir -Force
& "$env:WINDIR/Microsoft.NET/Framework64/v4.0.30319/csc.exe" /nologo /target:winexe "/win32icon:$PSScriptRoot/spotify-login.ico" "/resource:$PSScriptRoot/spotify-login.ico,SpotifyLogin.ico" /platform:x64 /out:"$dir/MusicView.exe" /reference:"$dir/Microsoft.Web.WebView2.Core.dll" /reference:"$dir/Microsoft.Web.WebView2.WinForms.dll" (Join-Path $PSScriptRoot "MusicView.cs")
if($LASTEXITCODE){throw 'MusicView compilation failed'}
