param([ValidatePattern('^[a-z]{20}$')][string]$Projeto = 'jnznizrtbivrvqkskcep')
$ErrorActionPreference = 'Stop'
$arquivoSegredo = $null
$ponteiroSegredo = [IntPtr]::Zero
try {
    $chaveProtegida = Read-Host 'Cole a chave CircuitDigest (entrada oculta)' -AsSecureString
    $ponteiroSegredo = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($chaveProtegida)
    $chaveTexto = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ponteiroSegredo)
    if ($chaveTexto -notmatch '^cd_[A-Za-z0-9_]+$') { throw 'Chave inválida.' }
    $arquivoSegredo = [System.IO.Path]::GetTempFileName()
    $usuarioAtual = [Security.Principal.WindowsIdentity]::GetCurrent().User
    $permissoesArquivo = New-Object Security.AccessControl.FileSecurity
    $permissoesArquivo.SetAccessRuleProtection($true, $false)
    $permissoesArquivo.SetOwner($usuarioAtual)
    $regraUsuario = New-Object Security.AccessControl.FileSystemAccessRule($usuarioAtual, 'FullControl', 'Allow')
    $permissoesArquivo.AddAccessRule($regraUsuario)
    Set-Acl -LiteralPath $arquivoSegredo -AclObject $permissoesArquivo
    [System.IO.File]::WriteAllText($arquivoSegredo, "CIRCUITDIGEST_API_KEY=$chaveTexto`nCIRCUITDIGEST_MONTHLY_LIMIT=80`n", [System.Text.UTF8Encoding]::new($false))
    & npx.cmd --yes supabase@2.113.0 secrets set --env-file $arquivoSegredo --project-ref $Projeto
    if ($LASTEXITCODE -ne 0) { throw 'Não foi possível configurar o segredo. Confira o login e a permissão no projeto Supabase.' }
    Write-Host 'Reconhecimento configurado no servidor. A chave não foi colocada no código.'
} finally {
    if ($arquivoSegredo -and (Test-Path -LiteralPath $arquivoSegredo)) { Remove-Item -LiteralPath $arquivoSegredo -Force }
    if ($ponteiroSegredo -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ponteiroSegredo) }
    $chaveTexto = $null
    if ($chaveProtegida) { $chaveProtegida.Dispose() }
}
