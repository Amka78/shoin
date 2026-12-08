# electrobun dev 終了後も Windows 側に孤児として残る dev プロセスとビルドロックを掃除する。
# bash の「bun run dev」は exit 0 で戻る一方、launcher / hutch / hutch-engine / electrobun.exe は
# 独立して生存し続け、.hutch\locks\electrobun-build.lock を握ったまま次の起動を
# 「Waiting for the project build lock...」で永久にブロックする（2026-12-08 実測）。
#
# 対象は「コマンドラインがこの shim ディレクトリを参照しているプロセス」が存在する場合の
# launcher / hutch / hutch-engine / electrobun のみ。shim 経由でない他の electrobun 開発には触れない。
$shim = $PSScriptRoot

$procs = @(Get-CimInstance Win32_Process | Where-Object {
    $_.Name -match '^(launcher|hutch|hutch-engine|electrobun)'
})

$hasShimProcess = $procs | Where-Object { $_.CommandLine -like "*$shim*" }

if ($hasShimProcess) {
    foreach ($p in $procs) {
        Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
    }
    # kill 直後はファイルハンドルが解放されるまで少し時間がかかる。
    # 直後に削除すると sharing violation でロックファイルが残るため待ってから消す。
    Start-Sleep -Milliseconds 500
}

foreach ($lock in @('.hutch\locks\electrobun-build.lock', '.hutch\locks\electrobun-readers')) {
    $target = Join-Path $shim $lock
    for ($attempt = 0; $attempt -lt 3; $attempt++) {
        Remove-Item -Path $target -Recurse -Force -ErrorAction SilentlyContinue
        if (-not (Test-Path $target)) { break }
        Start-Sleep -Milliseconds 500
    }
}