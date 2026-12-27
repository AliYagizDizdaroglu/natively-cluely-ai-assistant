# idle-ms.ps1: READS how long the interactive user has been without keyboard or mouse input (GetLastInputInfo) and prints one line: IDLE ms=<n>.
# Changes nothing. Exit 0 when it could read; exit 3 when GetLastInputInfo failed. Must run in the user's logon session (a scheduled task as Interactive does).
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class IdleInfo {
    [StructLayout(LayoutKind.Sequential)] struct LASTINPUTINFO { public uint cbSize; public uint dwTime; }
    [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LASTINPUTINFO p);
    public static long IdleMs() {
        LASTINPUTINFO i = new LASTINPUTINFO(); i.cbSize = (uint)Marshal.SizeOf(i);
        if (!GetLastInputInfo(ref i)) return -1;
        return (long)unchecked((uint)Environment.TickCount - i.dwTime);
    }
}
'@
$idleMs = [IdleInfo]::IdleMs()
if ($idleMs -lt 0) { Write-Output 'IDLE unreadable'; exit 3 }
Write-Output ('IDLE ms={0}' -f $idleMs)
exit 0
