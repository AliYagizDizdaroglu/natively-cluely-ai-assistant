# Renders texts to wav FILES with Windows SAPI (no speaker output) and records each word's audio position. Prints ids only.
param([string]$List)
$ErrorActionPreference = 'Stop'
[System.Diagnostics.Process]::GetCurrentProcess().PriorityClass = 'BelowNormal'
Add-Type -AssemblyName System.Speech
Add-Type -ReferencedAssemblies System.Speech -TypeDefinition @"
using System; using System.Collections.Generic; using System.Globalization; using System.Speech.Synthesis; using System.Speech.AudioFormat;
public static class Synth {
  public static string Render(string text, string path) {
    var marks = new List<string>();
    using (var s = new SpeechSynthesizer()) {
      s.SelectVoice("Microsoft David Desktop");
      var done = new System.Threading.ManualResetEvent(false);
      s.SpeakProgress += (o, e) => { lock (marks) marks.Add("[" + e.CharacterPosition + "," + e.AudioPosition.TotalMilliseconds.ToString(CultureInfo.InvariantCulture) + "]"); };
      s.SpeakCompleted += (o, e) => done.Set();
      s.SetOutputToWaveFile(path, new SpeechAudioFormatInfo(24000, AudioBitsPerSample.Sixteen, AudioChannel.Mono));
      s.SpeakAsync(text);
      if (!done.WaitOne(120000)) throw new Exception("synthesis timeout");
      System.Threading.Thread.Sleep(100);
      s.SetOutputToNull();
    }
    lock (marks) return "[" + string.Join(",", marks.ToArray()) + "]";
  }
}
"@
foreach ($it in (Get-Content -Raw -Encoding UTF8 -LiteralPath $List | ConvertFrom-Json)) {
  $m = [Synth]::Render($it.text, $it.wav)
  Set-Content -LiteralPath ($it.wav + '.marks.json') -Value $m -Encoding ASCII
  Write-Output $it.id
}
