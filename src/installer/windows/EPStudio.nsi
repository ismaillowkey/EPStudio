Unicode True
!include "MUI2.nsh"
!include "x64.nsh"
!ifndef CONFIG_FILE
  !error "Build through runapp_or_build_windows.bat --action installer."
!endif
!include "${CONFIG_FILE}"

Name "EP Studio"
OutFile "${SETUP_FILE}"
InstallDir "$LOCALAPPDATA\Programs\Ismail Lowkey\EP Studio"
InstallDirRegKey HKCU "Software\Ismail Lowkey\EPStudio" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
ManifestDPIAware True
VIProductVersion "${APP_VERSION}.0"
VIAddVersionKey /LANG=1033 "ProductName" "EP Studio"
VIAddVersionKey /LANG=1033 "CompanyName" "Ismail Lowkey"
VIAddVersionKey /LANG=1033 "FileDescription" "EP Studio Setup"
VIAddVersionKey /LANG=1033 "FileVersion" "${APP_VERSION}.0"
VIAddVersionKey /LANG=1033 "ProductVersion" "${APP_VERSION}"
VIAddVersionKey /LANG=1033 "LegalCopyright" "Ismail Lowkey"

!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TEXT "This setup installs EP Studio for your Windows account.$\r$\n$\r$\nRequired components: .NET 10 x64, Windows App Runtime 1.7 x64, and Microsoft Edge WebView2 Runtime.$\r$\n$\r$\nThese runtimes are not included. Install them separately before running EP Studio."
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_OK|MB_ICONSTOP "EP Studio requires 64-bit Windows."
    Abort
  ${EndIf}
  SetShellVarContext current
  SetRegView 64
FunctionEnd

Function un.onInit
  SetShellVarContext current
  SetRegView 64
FunctionEnd

Section "EP Studio"
  !include "${INSTALL_FILES}"
  SetOutPath "$INSTDIR"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateDirectory "$SMPROGRAMS\Ismail Lowkey\EP Studio"
  CreateShortcut "$SMPROGRAMS\Ismail Lowkey\EP Studio\EP Studio.lnk" "$INSTDIR\EPStudio.App.exe" "" "$INSTDIR\EPStudio.App.exe" 0
  WriteRegStr HKCU "Software\Ismail Lowkey\EPStudio" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\EPStudio" "DisplayName" "EP Studio"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\EPStudio" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\EPStudio" "Publisher" "Ismail Lowkey"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\EPStudio" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\EPStudio" "DisplayIcon" "$INSTDIR\EPStudio.App.exe,0"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\EPStudio" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\EPStudio" "URLInfoAbout" "https://github.com/ismaillowkey/EPStudio"
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\EPStudio" "EstimatedSize" ${INSTALL_SIZE_KB}
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\EPStudio" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\EPStudio" "NoRepair" 1
SectionEnd

Section "Uninstall"
  !include "${UNINSTALL_FILES}"
  Delete "$INSTDIR\Uninstall.exe"
  Delete "$SMPROGRAMS\Ismail Lowkey\EP Studio\EP Studio.lnk"
  RMDir "$SMPROGRAMS\Ismail Lowkey\EP Studio"
  RMDir "$SMPROGRAMS\Ismail Lowkey"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\EPStudio"
  DeleteRegKey HKCU "Software\Ismail Lowkey\EPStudio"
SectionEnd
