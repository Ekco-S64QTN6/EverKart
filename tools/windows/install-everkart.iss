; "Install EverKart.exe", in the project's main folder: for a player who downloads the project as a ZIP. The
; Setup itself (EverKart-Setup.exe, installer.iss) is too big for the repository (GitHub takes no file over 100
; MB there), so this one downloads it from the latest release, checks it against the release's
; EverKart-Setup.exe.sha256, and runs it. It never changes with a new version: it always takes the latest.
;   ISCC /DArt=<pictures> /O<folder> install-everkart.iss            (tools/windows/build.sh)
;   "Install EverKart.exe" /FROM=<address of the two files> /SETUP="<options for the Setup>"   (its test)
#ifndef Art
  #define Art "..\..\work\windows\art"
#endif
#define Latest "https://github.com/Ekco-S64QTN6/EverKart/releases/latest"

[Setup]
AppId={{3F0B9C62-5D7A-4E0B-9B53-2A6E8C1D4F70}
AppName=EverKart
AppVersion=1
AppPublisher=EverKart contributors
AppPublisherURL=https://github.com/Ekco-S64QTN6/EverKart
AppCopyright=EverKart contributors. EverQuest is a trademark of Daybreak Game Company LLC.
CreateAppDir=no
Uninstallable=no
PrivilegesRequired=lowest
DisableWelcomePage=no
DisableReadyPage=yes
DisableFinishedPage=yes
SetupIconFile={#Art}\icon.ico
WizardStyle=modern
WizardImageFile={#Art}\wizard-100.bmp,{#Art}\wizard-150.bmp,{#Art}\wizard-200.bmp,{#Art}\wizard-300.bmp
WizardSmallImageFile={#Art}\small-100.bmp,{#Art}\small-150.bmp,{#Art}\small-200.bmp,{#Art}\small-300.bmp
OutputBaseFilename=Install EverKart
VersionInfoDescription=Downloads and starts EverKart's Setup
VersionInfoProductName=EverKart

[Messages]
SetupWindowTitle=Install EverKart
WelcomeLabel1=Install EverKart
WelcomeLabel2=This downloads EverKart's Setup from GitHub (about 190 MB) and starts it.%n%nThe Setup then asks where your EverQuest is, checks that the files the game needs are there, and builds EverKart from them on this computer.
ClickNext=Click Install to download it, or Cancel to stop.

[Run]
Filename: "{tmp}\EverKart-Setup.exe"; Parameters: "{param:SETUP|}"; Flags: waituntilterminated hidewizard; Check: Downloaded

[Code]
var
  Page: TDownloadWizardPage;
  Got: Boolean;

function Downloaded: Boolean;
begin
  Result := Got;
end;

procedure InitializeWizard;
begin
  Page := CreateDownloadPage('Downloading EverKart''s Setup', 'From GitHub, about 190 MB: a few minutes on a slow connection.', nil);
end;

// one file into {tmp}; '' when it worked, else what went wrong
function Fetch(const Url, Name, Sha: String): String;
begin
  Result := '';
  try
    if WizardSilent then
      DownloadTemporaryFile(Url, Name, Sha, nil)
    else begin
      Page.Clear;
      Page.Add(Url, Name, Sha);
      Page.Show;
      try
        Page.Download;
      finally
        Page.Hide;
      end;
    end;
  except
    Result := GetExceptionMessage;
  end;
end;

// the fingerprint, then the Setup checked against it
function GetSetup: String;
var
  From, Sha: String;
  Text: AnsiString;
begin
  From := ExpandConstant('{param:FROM|{#Latest}/download}');
  Result := Fetch(From + '/EverKart-Setup.exe.sha256', 'EverKart-Setup.exe.sha256', '');
  if Result = '' then begin
    Sha := '';
    if LoadStringFromFile(ExpandConstant('{tmp}\EverKart-Setup.exe.sha256'), Text) then
      Sha := Lowercase(Trim(Copy(String(Text), 1, 64)));
    if Length(Sha) <> 64 then
      Result := 'The release has no fingerprint for the Setup.'
    else
      Result := Fetch(From + '/EverKart-Setup.exe', 'EverKart-Setup.exe', Sha);
  end;
  if Result <> '' then
    Result := 'EverKart''s Setup could not be downloaded:' + #13#10 + Result + #13#10#13#10
      + 'Check that this computer is on the internet, then try again. Or download EverKart-Setup.exe yourself from' + #13#10 + '{#Latest}';
  Got := Result = '';
end;

// its one page's button says what it does
procedure CurPageChanged(CurPageID: Integer);
begin
  if CurPageID = wpWelcome then
    WizardForm.NextButton.Caption := SetupMessage(msgButtonInstall);
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var
  Problem: String;
begin
  Result := True;
  if (CurPageID = wpWelcome) and not Got and not WizardSilent then begin
    Problem := GetSetup;
    if Problem <> '' then begin
      MsgBox(Problem, mbError, MB_OK);
      Result := False;
    end;
  end;
end;

// (a silent run never clicks Install: it is fetched here)
function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  Result := '';
  if not Got then
    Result := GetSetup;
end;
