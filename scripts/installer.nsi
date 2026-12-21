!include "MUI2.nsh"

# General configuration
Name "TrimBin"
OutFile "../release/TrimBin-Setup-1.1.0.exe"
InstallDir "$LOCALAPPDATA\Programs\TrimBin"
InstallDirRegKey HKCU "Software\TrimBin" ""
RequestExecutionLevel user
SetCompressor /SOLID lzma

# Interface Settings
!define MUI_ABORTWARNING

# Pages
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\TrimBin.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Launch TrimBin"
!insertmacro MUI_PAGE_FINISH

# Uninstaller Pages
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

# Language
!insertmacro MUI_LANGUAGE "English"

# Installer Section
Section "TrimBin Core" SecCore
  SetOutPath "$INSTDIR"
  File /r "../dist-packager/TrimBin-win32-x64/*.*"

  # Create shortcuts
  CreateDirectory "$SMPROGRAMS\TrimBin"
  CreateShortcut "$SMPROGRAMS\TrimBin\TrimBin.lnk" "$INSTDIR\TrimBin.exe" "" "$INSTDIR\TrimBin.exe" 0
  CreateShortcut "$SMPROGRAMS\TrimBin\Uninstall TrimBin.lnk" "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\TrimBin.lnk" "$INSTDIR\TrimBin.exe" "" "$INSTDIR\TrimBin.exe" 0

  # Write uninstaller
  WriteUninstaller "$INSTDIR\Uninstall.exe"

  # Registry entries for Add/Remove Programs
  WriteRegStr HKCU "Software\TrimBin" "" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\TrimBin" "DisplayName" "TrimBin"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\TrimBin" "DisplayVersion" "1.1.0"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\TrimBin" "DisplayIcon" "$INSTDIR\TrimBin.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\TrimBin" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\TrimBin" "Publisher" "Cri-Lab-code"
SectionEnd

# Uninstaller Section
Section "Uninstall"
  RMDir /r "$INSTDIR"
  Delete "$SMPROGRAMS\TrimBin\TrimBin.lnk"
  Delete "$SMPROGRAMS\TrimBin\Uninstall TrimBin.lnk"
  RMDir "$SMPROGRAMS\TrimBin"
  Delete "$DESKTOP\TrimBin.lnk"

  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\TrimBin"
  DeleteRegKey HKCU "Software\TrimBin"
SectionEnd
