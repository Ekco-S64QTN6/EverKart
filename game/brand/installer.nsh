; EverKart's Windows installer: what it says and its colours (electron-builder.config.cjs has the rest,
; tools/brand.mjs draws its pictures). Parchment pages with dark ink, as in the spell book.
SetFont "Segoe UI" 9
!define MUI_BGCOLOR "F4EAD2"
!define MUI_TEXTCOLOR "2B160B"
!define MUI_INSTFILESPAGE_COLORS "F6C453 1A0C08"

!ifndef BUILD_UNINSTALLER
  !define MUI_WELCOMEPAGE_TITLE "Welcome to EverKart"
  !define MUI_WELCOMEPAGE_TEXT "Kart racing through the zones of Norrath, built on this computer from your own EverQuest files.$\r$\n$\r$\nSeventeen tracks, every classic race at the wheel, camps and trains and dragons beside the road, split screen and online races.$\r$\n$\r$\nEverKart goes into your Start menu and onto your desktop. Have about 2 GB free.$\r$\n$\r$\nThis copy holds art from your EverQuest: it is yours alone, please do not pass it on."
  !define MUI_DIRECTORYPAGE_TEXT_TOP "Choose where EverKart goes. The suggested folder is fine for nearly everyone."
  !define MUI_FINISHPAGE_TITLE "EverKart is ready"
  !define MUI_FINISHPAGE_TEXT "You find it in the Start menu and on your desktop. Plug in a controller, or drive with the arrow keys.$\r$\n$\r$\nSafe travels, and mind the trains."
  !define MUI_FINISHPAGE_RUN_TEXT "Race now"

  !macro customWelcomePage
    !insertmacro skipPageIfUpdated
    !insertmacro MUI_PAGE_WELCOME
  !macroend
!else
  !define MUI_WELCOMEPAGE_TITLE "Leaving Norrath?"
  !define MUI_WELCOMEPAGE_TEXT "This takes EverKart off this computer.$\r$\n$\r$\nYour trophies and settings stay, in case you come back, and so do your EverQuest files: EverKart never touches them."
  !define MUI_FINISHPAGE_TITLE "EverKart is gone"
  !define MUI_FINISHPAGE_TEXT "Thank you for racing. Norrath is still there."
!endif
