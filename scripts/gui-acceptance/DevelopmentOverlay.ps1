# Loaded AFTER the unchanged continuation policy, only by the new development package.
# Save the existing implementation so admission, isolation and stage commands stay shared.
$script:BaseValidationOverlay = ${function:New-TauriValidationOverlay}
function New-TauriValidationOverlay([System.Collections.IDictionary]$BaseConfig, [string]$Root) {
    $overlay = & $script:BaseValidationOverlay $BaseConfig $Root
    $overlay.build.features = @('dev-build')
    return $overlay
}
