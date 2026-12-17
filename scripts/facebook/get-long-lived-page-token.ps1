param()

$ErrorActionPreference = "Stop"
$GraphApiVersion = "v27.0"
$ExpectedPageId = "1444739262063340"
$ExpectedPageName = "Bible for All.ca"
$RequiredPermissions = @("pages_show_list", "pages_read_engagement", "pages_manage_posts")
$RequestTimeoutSeconds = 20

$appSecretSecure = $null
$userTokenSecure = $null
$appSecretPointer = [IntPtr]::Zero
$userTokenPointer = [IntPtr]::Zero
$appSecret = $null
$userToken = $null
$appAccessToken = $null
$pageToken = $null
$httpClient = $null

function ConvertFrom-SecurePrompt {
  param([Parameter(Mandatory)][SecureString]$SecureValue)
  $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($SecureValue)
  try {
    return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
  } finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
  }
}

function Get-GraphErrorCode {
  param([string]$ResponseText)
  try {
    $parsed = $ResponseText | ConvertFrom-Json
    if ($parsed.error.code -is [int]) { return [string]$parsed.error.code }
    return "unknown"
  } catch {
    return "unknown"
  }
}

function Invoke-MetaGet {
  param(
    [Parameter(Mandatory)][System.Net.Http.HttpClient]$Client,
    [Parameter(Mandatory)][string]$Uri,
    [Parameter(Mandatory)][string]$BearerToken,
    [Parameter(Mandatory)][string]$Phase
  )

  $request = [System.Net.Http.HttpRequestMessage]::new([System.Net.Http.HttpMethod]::Get, $Uri)
  $request.Headers.Authorization = [System.Net.Http.Headers.AuthenticationHeaderValue]::new("Bearer", $BearerToken)
  $response = $null
  try {
    try {
      $response = $Client.SendAsync($request).GetAwaiter().GetResult()
    } catch {
      throw "SAFE:Network request failed during $Phase."
    }

    $responseText = $response.Content.ReadAsStringAsync().GetAwaiter().GetResult()
    if (-not $response.IsSuccessStatusCode) {
      $status = [int]$response.StatusCode
      $code = Get-GraphErrorCode -ResponseText $responseText
      throw "SAFE:Meta rejected $Phase (HTTP $status, Graph error code $code). Response text was suppressed."
    }

    try {
      return $responseText | ConvertFrom-Json
    } catch {
      throw "SAFE:Meta returned unreadable JSON during $Phase. Response text was suppressed."
    }
  } finally {
    if ($response) { $response.Dispose() }
    $request.Dispose()
  }
}

function Get-ExpirySummary {
  param([object]$EpochValue)
  if ($null -eq $EpochValue -or [long]$EpochValue -eq 0) { return "Never" }
  $expiration = [DateTimeOffset]::FromUnixTimeSeconds([long]$EpochValue).ToLocalTime()
  $daysRemaining = [Math]::Floor(($expiration - [DateTimeOffset]::Now).TotalDays)
  return "{0:yyyy-MM-dd HH:mm zzz} ({1} days remaining)" -f $expiration, $daysRemaining
}

try {
  $appId = (Read-Host "Meta App ID").Trim()
  if ($appId -notmatch '^\d{5,30}$') {
    throw "SAFE:Meta App ID must contain only digits."
  }

  $appSecretSecure = Read-Host "Meta App Secret (hidden input)" -AsSecureString
  $userTokenSecure = Read-Host "Existing User/System User Token (hidden input)" -AsSecureString
  $appSecret = ConvertFrom-SecurePrompt -SecureValue $appSecretSecure
  $userToken = ConvertFrom-SecurePrompt -SecureValue $userTokenSecure
  if ([string]::IsNullOrWhiteSpace($appSecret) -or [string]::IsNullOrWhiteSpace($userToken)) {
    throw "SAFE:App Secret and User Token are required."
  }

  $appAccessToken = "$appId|$appSecret"
  $handler = [System.Net.Http.HttpClientHandler]::new()
  $handler.AllowAutoRedirect = $false
  $httpClient = [System.Net.Http.HttpClient]::new($handler)
  $httpClient.Timeout = [TimeSpan]::FromSeconds($RequestTimeoutSeconds)

  $debugBase = "https://graph.facebook.com/$GraphApiVersion/debug_token"
  $userDebugUri = "$debugBase`?input_token=$([Uri]::EscapeDataString($userToken))"
  $userDebug = Invoke-MetaGet -Client $httpClient -Uri $userDebugUri -BearerToken $appAccessToken -Phase "User token validation"
  $userInfo = $userDebug.data
  if (-not $userInfo.is_valid) { throw "SAFE:Meta reports that the supplied User/System User Token is invalid." }
  if ([string]$userInfo.app_id -ne $appId) { throw "SAFE:The supplied User/System User Token belongs to a different Meta app." }

  $userScopes = @($userInfo.scopes | ForEach-Object { [string]$_ })
  $missingUserScopes = @($RequiredPermissions | Where-Object { $userScopes -notcontains $_ })
  if ($missingUserScopes.Count -gt 0) {
    throw "SAFE:The User/System User Token lacks required permission(s): $($missingUserScopes -join ', ')."
  }

  $userExpiry = [long]$userInfo.expires_at
  if ($userExpiry -gt 0 -and ($userExpiry - [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()) -lt (30 * 24 * 60 * 60)) {
    throw "SAFE:The supplied User/System User Token expires in under 30 days. Obtain or exchange a longer-lived source token first. No Page Token was saved."
  }

  $accountsUri = "https://graph.facebook.com/$GraphApiVersion/me/accounts?fields=id,name,tasks,access_token&limit=100"
  $accounts = Invoke-MetaGet -Client $httpClient -Uri $accountsUri -BearerToken $userToken -Phase "Page account lookup"
  $page = @($accounts.data | Where-Object { [string]$_.id -eq $ExpectedPageId } | Select-Object -First 1)
  if ($page.Count -ne 1) {
    throw "SAFE:Meta did not return the expected Page ID $ExpectedPageId for this token. No Page Token was saved."
  }
  $page = $page[0]
  if (([string]$page.name).Trim().ToLowerInvariant() -ne $ExpectedPageName.ToLowerInvariant()) {
    throw "SAFE:The expected Page ID was returned with a different Page name. No Page Token was saved."
  }
  if ([string]::IsNullOrWhiteSpace([string]$page.access_token)) {
    throw "SAFE:Meta returned the Page but did not provide a Page Access Token. No Page Token was saved."
  }

  $pageTasks = @($page.tasks | ForEach-Object { [string]$_ })
  if (($pageTasks -notcontains "MANAGE") -and ($pageTasks -notcontains "CREATE_CONTENT") -and ($pageTasks -notcontains "PROFILE_PLUS_CREATE_CONTENT")) {
    throw "SAFE:System User/User access for the Page lacks MANAGE or a content-creation task. No Page Token was saved."
  }

  $pageToken = [string]$page.access_token
  $pageDebugUri = "$debugBase`?input_token=$([Uri]::EscapeDataString($pageToken))"
  $pageDebug = Invoke-MetaGet -Client $httpClient -Uri $pageDebugUri -BearerToken $appAccessToken -Phase "Page token validation"
  $pageInfo = $pageDebug.data
  if (-not $pageInfo.is_valid) { throw "SAFE:Meta reports that the returned Page Token is invalid. No token was saved." }
  if ([string]$pageInfo.app_id -ne $appId) { throw "SAFE:The returned Page Token belongs to a different Meta app. No token was saved." }
  if ([string]$pageInfo.type -notmatch '^(?i:page)$') { throw "SAFE:Meta did not identify the returned token as a Page token. No token was saved." }

  $pageIdentityUri = "https://graph.facebook.com/$GraphApiVersion/me?fields=id,name"
  $pageIdentity = Invoke-MetaGet -Client $httpClient -Uri $pageIdentityUri -BearerToken $pageToken -Phase "Page token identity check"
  if ([string]$pageIdentity.id -ne $ExpectedPageId -or ([string]$pageIdentity.name).Trim().ToLowerInvariant() -ne $ExpectedPageName.ToLowerInvariant()) {
    throw "SAFE:The Page Token identity did not match Bible for All.ca and the expected Page ID. No token was saved."
  }

  $pageScopes = @($pageInfo.scopes | ForEach-Object { [string]$_ })
  $missingPageScopes = @($RequiredPermissions | Where-Object { $pageScopes -notcontains $_ })
  if ($missingPageScopes.Count -gt 0) {
    throw "SAFE:The Page Token lacks required permission(s): $($missingPageScopes -join ', '). No token was saved."
  }

  foreach ($grant in @($pageInfo.granular_scopes)) {
    if ($RequiredPermissions -contains [string]$grant.scope) {
      $targetIds = @($grant.target_ids | ForEach-Object { [string]$_ })
      if ($targetIds.Count -gt 0 -and $targetIds -notcontains $ExpectedPageId) {
        throw "SAFE:Permission $($grant.scope) is not granted for the expected Page ID. No token was saved."
      }
    }
  }

  $pageExpiry = Get-ExpirySummary -EpochValue $pageInfo.expires_at
  $pageDataExpiry = Get-ExpirySummary -EpochValue $pageInfo.data_access_expires_at
  if ([long]$pageInfo.expires_at -gt 0 -and ([long]$pageInfo.expires_at - [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()) -lt (30 * 24 * 60 * 60)) {
    throw "SAFE:The returned Page Token expires in under 30 days. It was not saved as a long-lived token."
  }

  $secretDirectory = Join-Path $env:LOCALAPPDATA "BibleForAll\Secrets"
  $null = New-Item -ItemType Directory -Path $secretDirectory -Force
  $timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
  $tokenFile = Join-Path $secretDirectory "facebook-page-token-$ExpectedPageId-$timestamp.secure"
  $securePageToken = ConvertTo-SecureString -String $pageToken -AsPlainText -Force
  $encryptedPageToken = ConvertFrom-SecureString -SecureString $securePageToken
  Set-Content -LiteralPath $tokenFile -Value $encryptedPageToken -Encoding UTF8 -NoNewline

  [pscustomobject]@{
    result = "verified-and-saved"
    pageName = [string]$pageIdentity.name
    pageId = [string]$pageIdentity.id
    tokenType = [string]$pageInfo.type
    tokenValid = [bool]$pageInfo.is_valid
    tokenExpires = $pageExpiry
    dataAccessExpires = $pageDataExpiry
    scopes = $pageScopes
    pageTasks = $pageTasks
    encryptedTokenFile = $tokenFile
    tokenOutput = "Suppressed. Token is DPAPI-encrypted for this Windows user."
  } | ConvertTo-Json -Depth 5
} catch {
  $safeMessage = [string]$_.Exception.Message
  if ($safeMessage.StartsWith("SAFE:")) {
    [Console]::Error.WriteLine($safeMessage.Substring(5))
  } else {
    [Console]::Error.WriteLine("Token retrieval or verification failed. Sensitive response details were suppressed.")
  }
  exit 1
} finally {
  if ($httpClient) { $httpClient.Dispose() }
  if ($appSecretSecure) { $appSecretSecure.Dispose() }
  if ($userTokenSecure) { $userTokenSecure.Dispose() }
  if ($appSecretPointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($appSecretPointer) }
  if ($userTokenPointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($userTokenPointer) }
  $appSecret = $null
  $userToken = $null
  $appAccessToken = $null
  $pageToken = $null
  $securePageToken = $null
  $encryptedPageToken = $null
}
