param([Parameter(Mandatory=$true)][int]$ChromeGpuPid)
$ErrorActionPreference='Stop'
try {
    if ($ChromeGpuPid -le 0) { throw 'Invalid PID' }
    $process=Get-Process -Id $ChromeGpuPid
    if ($process.ProcessName -ne 'chrome') { throw 'Chrome exited' }
    $items=@(Get-CimInstance -ClassName Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine -Filter "Name LIKE 'pid[_]$ChromeGpuPid[_]%'" -OperationTimeoutSec 4 |
        Where-Object { $_.Name.StartsWith("pid_$($ChromeGpuPid)_") } |
        Select-Object Name, UtilizationPercentage)
    if (-not $items.Count) { throw 'No matching GPU engine counters' }
    @{pid=$ChromeGpuPid; engines=$items; maxEnginePct=($items | Measure-Object -Property UtilizationPercentage -Maximum).Maximum} | ConvertTo-Json -Depth 4 -Compress
} catch {
    @{pid=$ChromeGpuPid; unavailable=$_.Exception.Message} | ConvertTo-Json -Compress
}