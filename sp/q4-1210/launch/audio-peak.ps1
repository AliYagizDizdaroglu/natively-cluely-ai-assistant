# audio-peak.ps1: READS the default render endpoint's peak meter for -Seconds (default 5) and prints one line: PEAK max=<0..1> samples=<n>.
# Plays nothing, opens no stream (IAudioMeterInformation only). Exit 0 always when it could read; exit 3 when the meter could not be opened.
# What this machine plays is what the app hears (project_system_audio_contamination): a peak above the gate means the machine is not quiet.
param([int]$Seconds = 5)
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IMMDeviceEnumerator { int NotImpl1(); [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppDevice); }
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IMMDevice { [PreserveSig] int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface); }
[Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IAudioMeterInformation { [PreserveSig] int GetPeakValue(out float pfPeak); }
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumeratorComObject { }
public static class PeakMeter {
    static IAudioMeterInformation Open() {
        var en = (IMMDeviceEnumerator)new MMDeviceEnumeratorComObject();
        IMMDevice dev; if (en.GetDefaultAudioEndpoint(0, 1, out dev) != 0) return null;
        Guid iid = typeof(IAudioMeterInformation).GUID; object o;
        if (dev.Activate(ref iid, 23, IntPtr.Zero, out o) != 0) return null;
        return (IAudioMeterInformation)o;
    }
    public static float Max(int ms, out int n) { n = -1; var m = Open(); if (m == null) return -1f; float mx = 0f; n = 0; var end = DateTime.UtcNow.AddMilliseconds(ms); while (DateTime.UtcNow < end) { float p; m.GetPeakValue(out p); if (p > mx) mx = p; n++; System.Threading.Thread.Sleep(50); } return mx; }
}
'@
$n = 0
$max = [PeakMeter]::Max($Seconds * 1000, [ref]$n)
if ($max -lt 0) { Write-Output 'PEAK unreadable'; exit 3 }
Write-Output ('PEAK max={0:N4} samples={1}' -f $max, $n)
exit 0