$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$backendRoot = Join-Path $repoRoot 'backend'
$env:SPRING_PROFILES_ACTIVE = 'local'
$env:SESSION_COOKIE_SECURE = 'true'
Push-Location $backendRoot
try {
    $jar = Join-Path $backendRoot 'target\agriconnentor-0.0.1-SNAPSHOT.jar'
    if (Test-Path $jar) {
        & java '-Duser.timezone=UTC' -jar $jar
    } else {
        & .\mvnw.cmd spring-boot:run '-Dspring-boot.run.jvmArguments=-Duser.timezone=UTC'
    }
    exit $LASTEXITCODE
}
finally {
    Pop-Location
}
