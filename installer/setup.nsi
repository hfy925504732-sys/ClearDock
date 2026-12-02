; 澄台 ClearDock 0.9.8（基于 0.7.7 干净基线重建）—— NSIS 安装脚本（x64，简体中文）
Unicode true
SetCompressor /SOLID lzma

!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "FileFunc.nsh"

!define APPNAME "澄台 ClearDock"
!define APPVER "1.0.0"
!define APPVERSION "1.0.0"
!define PUBLISHER "Yang"
!define APPEXE "ClearDock.exe"
!define REGKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\ClearDock"
!define APPPATHKEY "Software\Microsoft\Windows\App Paths\ClearDock.exe"

Name "${APPNAME} ${APPVER}"
OutFile "ClearDock-Setup-${APPVER}-x64.exe"
InstallDir "$PROGRAMFILES64\ClearDock"
InstallDirRegKey HKLM "${REGKEY}" "InstallLocation"
RequestExecutionLevel admin
BrandingText "澄台 ClearDock · 液态玻璃 Dock"
Icon "icon.ico"
UninstallIcon "icon.ico"

VIProductVersion "1.0.0.0"
VIAddVersionKey "ProductName" "${APPNAME}"
VIAddVersionKey "FileDescription" "${APPNAME} 安装程序"
VIAddVersionKey "FileVersion" "${APPVERSION}"
VIAddVersionKey "ProductVersion" "${APPVERSION}"
VIAddVersionKey "CompanyName" "${PUBLISHER}"
VIAddVersionKey "LegalCopyright" "MIT"

!define MUI_ABORTWARNING
!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_FUNCTION "LaunchClearDockAsUser"
!define MUI_FINISHPAGE_RUN_TEXT "现在启动 澄台 ClearDock"
!define MUI_FINISHPAGE_NOREBOOTSUPPORT

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "SimpChinese"
!insertmacro MUI_LANGUAGE "English"

Function .onInit
  nsExec::Exec 'taskkill /IM ClearDock.exe /F'
  Pop $0
  Sleep 500
  nsExec::Exec 'taskkill /IM gbhelper.exe /F'
  Pop $0
  nsExec::Exec 'taskkill /IM cdx-live.exe /F'
  Pop $0
  nsExec::Exec 'taskkill /IM cdx-native.exe /F'
  Pop $0
  nsExec::Exec 'taskkill /IM cdx-clipboard.exe /F'
  Pop $0
  nsExec::Exec 'taskkill /IM ClearDockDwmGlass.exe /F'
  Pop $0
  nsExec::Exec 'taskkill /IM cdx-veil.exe /F'
  Pop $0
  Sleep 400
FunctionEnd

Function LaunchClearDockAsUser
  ; 通过 explorer.exe 以普通桌面用户权限（Medium Integrity）启动 ClearDock，彻底避免管理员提权触发 Windows UIPI 拦截所有文件拖放！
  Exec '"$WINDIR\explorer.exe" "$INSTDIR\${APPEXE}"'
FunctionEnd

Section "ClearDock" SecMain
  SectionIn RO
  ; 写入文件前再确保一次旧进程彻底退出，避免文件被占用报错
  nsExec::Exec 'taskkill /IM ClearDock.exe /F /T'
  Pop $0
  nsExec::Exec 'taskkill /IM cleardock-helper.exe /F'
  Pop $0
  nsExec::Exec 'taskkill /IM gbhelper.exe /F'
  Pop $0
  nsExec::Exec 'taskkill /IM cdx-live.exe /F'
  Pop $0
  nsExec::Exec 'taskkill /IM cdx-native.exe /F'
  Pop $0
  nsExec::Exec 'taskkill /IM cdx-clipboard.exe /F'
  Pop $0
  nsExec::Exec 'taskkill /IM smtc-helper.exe /F'
  Pop $0
  nsExec::Exec 'taskkill /IM ClearDockDwmGlass.exe /F'
  Pop $0
  nsExec::Exec 'taskkill /IM cdx-veil.exe /F'
  Pop $0
  Sleep 1400
  ; 彻底清理旧版 resources\app，避免旧 main.js / package.json 与旧单功能辅助进程残留
  RMDir /r "$INSTDIR\resources\app"
  SetOverwrite on
  SetOutPath "$INSTDIR"
  File /r "payload\*.*"
  ; 安装器自带管理员权限，静默注册 DWM 液态玻璃计划任务，用户首次启动无需二次 UAC 弹窗
  nsExec::Exec '"$INSTDIR\resources\app\dwmglass\ClearDockDwmGlass.exe" --install-task'
  Pop $0

  WriteUninstaller "$INSTDIR\Uninstall ClearDock.exe"

  SetShellVarContext all
  CreateDirectory "$SMPROGRAMS\澄台 ClearDock"
  CreateShortCut "$SMPROGRAMS\澄台 ClearDock\澄台 ClearDock.lnk" "$INSTDIR\${APPEXE}" "" "$INSTDIR\${APPEXE}" 0
  CreateShortCut "$SMPROGRAMS\澄台 ClearDock\卸载 澄台 ClearDock.lnk" "$INSTDIR\Uninstall ClearDock.exe" "" "$INSTDIR\Uninstall ClearDock.exe" 0
  CreateShortCut "$DESKTOP\澄台 ClearDock.lnk" "$INSTDIR\${APPEXE}" "" "$INSTDIR\${APPEXE}" 0

  WriteRegStr HKLM "${REGKEY}" "DisplayName" "${APPNAME}"
  WriteRegStr HKLM "${REGKEY}" "DisplayVersion" "${APPVERSION}"
  WriteRegStr HKLM "${REGKEY}" "Publisher" "${PUBLISHER}"
  WriteRegStr HKLM "${REGKEY}" "DisplayIcon" "$INSTDIR\${APPEXE}"
  WriteRegStr HKLM "${REGKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKLM "${REGKEY}" "UninstallString" '"$INSTDIR\Uninstall ClearDock.exe"'
  WriteRegStr HKLM "${REGKEY}" "QuietUninstallString" '"$INSTDIR\Uninstall ClearDock.exe" /S'
  WriteRegDWORD HKLM "${REGKEY}" "NoModify" 1
  WriteRegDWORD HKLM "${REGKEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKLM "${REGKEY}" "EstimatedSize" "$0"

  WriteRegStr HKLM "${APPPATHKEY}" "" "$INSTDIR\${APPEXE}"
  WriteRegStr HKLM "${APPPATHKEY}" "Path" "$INSTDIR"
SectionEnd

Section "Uninstall"
  nsExec::Exec 'taskkill /IM ClearDock.exe /F'
  Pop $0
  nsExec::Exec 'taskkill /IM cleardock-helper.exe /F'
  Pop $0
  nsExec::Exec 'taskkill /IM gbhelper.exe /F'
  Pop $0
  nsExec::Exec 'taskkill /IM cdx-live.exe /F'
  Pop $0
  nsExec::Exec 'taskkill /IM cdx-native.exe /F'
  Pop $0
  nsExec::Exec 'taskkill /IM cdx-clipboard.exe /F'
  Pop $0
  nsExec::Exec 'taskkill /IM smtc-helper.exe /F'
  Pop $0
  nsExec::Exec 'taskkill /IM ClearDockDwmGlass.exe /F'
  Pop $0
  nsExec::Exec 'taskkill /IM cdx-veil.exe /F'
  Pop $0
  Sleep 1400

  nsExec::Exec '"$INSTDIR\resources\app\cleardock-helper.exe" --restore-anim'
  Pop $0
  nsExec::Exec 'schtasks /Delete /TN "ClearDock\DwmGlass" /F'
  Pop $0

  SetShellVarContext all
  Delete "$SMPROGRAMS\澄台 ClearDock\澄台 ClearDock.lnk"
  Delete "$SMPROGRAMS\澄台 ClearDock\卸载 澄台 ClearDock.lnk"
  RMDir "$SMPROGRAMS\澄台 ClearDock"
  Delete "$DESKTOP\澄台 ClearDock.lnk"

  DeleteRegKey HKLM "${REGKEY}"
  DeleteRegKey HKLM "${APPPATHKEY}"

  RMDir /r "$INSTDIR"
SectionEnd
