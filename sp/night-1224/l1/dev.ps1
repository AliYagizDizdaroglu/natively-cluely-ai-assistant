# dev.ps1 get | set <id> | restore <file> [delaySec] : default render endpoint, roles 0 console, 1 multimedia, 2 communications
param([string]$Cmd,[string]$A,[int]$Delay=0)
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IEnum { int N1(); [PreserveSig] int GetDefaultAudioEndpoint(int f, int r, out IDev d); }
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IDev { int Activate(); int OpenPropertyStore(); [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id); }
[Guid("f8679f50-850a-41cf-9c72-430f290290c8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IPol { int a(); int b(); int c(); int d(); int e(); int f(); int g(); int h(); int i(); int j(); [PreserveSig] int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string id, int role); }
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class EnumC { }
[ComImport, Guid("870af99c-171d-4f9e-af0d-e63df40c2bc9")] class PolC { }
public static class Dv { public static string Get(int r){ IDev d; if(((IEnum)new EnumC()).GetDefaultAudioEndpoint(0,r,out d)!=0) return ""; string s; d.GetId(out s); return s; }
 public static int Set(string id,int r){ return ((IPol)new PolC()).SetDefaultEndpoint(id,r); } }
'@
if($Delay){ Start-Sleep -Seconds $Delay }
switch($Cmd){
 'get' { 0..2 | % { [Dv]::Get($_) } }
 'set' { 0..2 | % { $h=[Dv]::Set($A,$_); if($h -ne 0){ "SETFAIL role $_ hr $h"; exit 4 } }; 'set ok' }
 'restore' { $i=0; Get-Content $A | ? { $_ } | % { [void][Dv]::Set($_,$i); $i++ }; 'restored' }
}
