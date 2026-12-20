; EverKart's Windows Setup (Inno Setup 6.7). tools/windows/build.sh compiles it:
;   ISCC /DVersion=0.3.0 /DStage=<what goes in> /DArt=<its pictures> installer.iss
;
; It carries the game's program, a Python of its own and the build tools - nothing of EverQuest's. It asks
; where the player's EverQuest is, checks that the files the game needs are there (tools\needs.txt), and
; builds the game from them on this computer (tools\build.py, into {app}\data). Run again over an
; installed game (a new version, or by the game's updater with /SILENT), it remembers the EverQuest folder
; and builds again only what changed. /EVERQUEST="<folder>" names the folder on the command line.
#ifndef Version
  #define Version "0.0.0"
#endif
#ifndef Stage
  #define Stage "..\..\work\windows\stage"
#endif
#ifndef Art
  #define Art "..\..\work\windows\art"
#endif

[Setup]
AppId={{8502C892-E648-41A6-AA62-7F422F11A6F8}
AppName=EverKart
AppVersion={#Version}
AppVerName=EverKart {#Version}
AppPublisher=EverKart contributors
AppPublisherURL=https://github.com/Ekco-S64QTN6/EverKart
AppSupportURL=https://github.com/Ekco-S64QTN6/EverKart/issues
AppUpdatesURL=https://github.com/Ekco-S64QTN6/EverKart/releases
AppCopyright=EverKart contributors. EverQuest is a trademark of Daybreak Game Company LLC.
DefaultDirName={autopf}\EverKart
DisableProgramGroupPage=yes
DisableReadyPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
SetupIconFile={#Art}\icon.ico
UninstallDisplayIcon={app}\EverKart.exe
UninstallDisplayName=EverKart
WizardStyle=modern
WizardImageFile={#Art}\wizard-100.bmp,{#Art}\wizard-150.bmp,{#Art}\wizard-200.bmp,{#Art}\wizard-300.bmp
WizardSmallImageFile={#Art}\small-100.bmp,{#Art}\small-150.bmp,{#Art}\small-200.bmp,{#Art}\small-300.bmp
Compression=lzma2/ultra64
SolidCompression=yes
LZMANumBlockThreads=2
; (the compressor in a 64-bit program of its own: in the compiler itself it ran out of memory)
LZMAUseSeparateProcess=yes
OutputBaseFilename=EverKart-Setup
CloseApplications=yes
RestartApplications=no
VersionInfoVersion={#Version}
VersionInfoProductName=EverKart
VersionInfoDescription=EverKart Setup
VersionInfoCopyright=EverKart contributors

[Messages]
WelcomeLabel1=EverKart
WelcomeLabel2=A kart racer through the zones of Norrath.%n%nEverKart is made from your own EverQuest files: you need EverQuest on this computer (Project 1999 works). Setup asks where it is, checks it has what the game needs, and builds the game from it. Nothing in your EverQuest folder is changed.%n%nAbout 3 GB of space is needed, and building takes a few minutes.
FinishedHeadingLabel=EverKart is ready
FinishedLabel=The game is built from your EverQuest files. When a new version comes out, EverKart offers it when it starts: one button, and it is updated.
ClickFinish=Click Finish to close Setup.

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[InstallDelete]
; the program and its tools are replaced whole (nothing of an older version left over); the game's data stays
Type: filesandordirs; Name: "{app}\resources"
Type: filesandordirs; Name: "{app}\locales"
Type: filesandordirs; Name: "{app}\tools"
Type: filesandordirs; Name: "{app}\tracks"
Type: filesandordirs; Name: "{app}\python"
Type: filesandordirs; Name: "{app}\fluidsynth"

[Files]
Source: "{#Stage}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#Stage}\tools\needs.txt"; Flags: dontcopy

[Icons]
Name: "{autoprograms}\EverKart"; Filename: "{app}\EverKart.exe"
Name: "{autodesktop}\EverKart"; Filename: "{app}\EverKart.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\EverKart.exe"; Description: "Race now"; Flags: nowait postinstall skipifsilent
Filename: "{app}\EverKart.exe"; Flags: nowait; Check: StartAfterUpdate

[UninstallDelete]
Type: filesandordirs; Name: "{app}\data"
Type: filesandordirs; Name: "{app}\tools"
Type: filesandordirs; Name: "{app}\python"

[Code]
var
  EqPage: TInputDirWizardPage;
  Said, Problem: String;
  Built: Boolean;

function Slash(const S: String): String;
begin
  Result := S;
  StringChangeEx(Result, '/', '\', True);
end;

// a folder with EverQuest in it: the folder itself, or one inside it (EverQuest copied in whole)
function EqIn(const Dir: String): String;
var
  F: TFindRec;
begin
  Result := '';
  if Dir = '' then Exit;
  if FileExists(AddBackslash(Dir) + 'global_chr.s3d') then begin
    Result := RemoveBackslashUnlessRoot(Dir);
    Exit;
  end;
  if FindFirst(AddBackslash(Dir) + '*', F) then
    try
      repeat
        if (F.Attributes and FILE_ATTRIBUTE_DIRECTORY <> 0) and (F.Name <> '.') and (F.Name <> '..')
          and FileExists(AddBackslash(Dir) + F.Name + '\global_chr.s3d') then begin
          Result := AddBackslash(Dir) + F.Name;
          Exit;
        end;
      until not FindNext(F);
    finally
      FindClose(F);
    end;
end;

// where EverQuest usually is
function FindEq: String;
var
  Places: TArrayOfString;
  I: Integer;
  D: String;
begin
  Places := ['{param:EVERQUEST|}', '{userdesktop}\Project1999', '{sd}\Project1999', '{sd}\P99', '{sd}\EverQuest', '{sd}\Games\Project1999',
             '{sd}\Games\EverQuest', '{commonpf32}\Sony\EverQuest', '{commonpf32}\Verant Interactive\EverQuest', '{commonpf}\Sony\EverQuest',
             '{sd}\Users\Public\Daybreak Game Company\Installed Games\EverQuest', '{sd}\Users\Public\Sony Online Entertainment\Installed Games\EverQuest',
             '{userdocs}\Project1999', '{userdocs}\EverQuest', 'D:\Project1999', 'D:\EverQuest', 'D:\Games\Project1999', 'D:\Games\EverQuest'];
  for I := 0 to GetArrayLength(Places) - 1 do begin
    D := EqIn(ExpandConstant(Places[I]));
    if D <> '' then begin
      Result := D;
      Exit;
    end;
  end;
  Result := '';
end;

// the files the game cannot do without that the folder has not got
function Missing(const Dir: String): TArrayOfString;
var
  Need: TArrayOfString;
  I, N: Integer;
  F: String;
begin
  SetArrayLength(Result, 0);
  ExtractTemporaryFile('needs.txt');
  if not LoadStringsFromFile(ExpandConstant('{tmp}\needs.txt'), Need) then Exit;
  N := 0;
  for I := 0 to GetArrayLength(Need) - 1 do begin
    F := Trim(Need[I]);
    if (F <> '') and not FileExists(AddBackslash(Dir) + Slash(F)) and not DirExists(AddBackslash(Dir) + Slash(F)) then begin
      SetArrayLength(Result, N + 1);
      Result[N] := Slash(F);
      N := N + 1;
    end;
  end;
end;

procedure InitializeWizard;
var
  Found: String;
begin
  EqPage := CreateInputDirPage(wpWelcome, 'Your EverQuest folder', 'EverKart is built from your own EverQuest files',
    'Choose the folder EverQuest is installed in (Project 1999 works). EverKart reads the zones, characters, sounds and music it needs from it, and changes nothing there.'
    + #13#10#13#10 + 'Then click Next: Setup checks the folder has every file the game needs.', False, '');
  EqPage.Add('');
  Found := ExpandConstant('{param:EVERQUEST|}');
  if Found = '' then Found := GetPreviousData('EverQuestFolder', '');
  if EqIn(Found) = '' then Found := FindEq else Found := EqIn(Found);
  EqPage.Values[0] := Found;
end;

procedure RegisterPreviousData(PreviousDataKey: Integer);
begin
  SetPreviousData(PreviousDataKey, 'EverQuestFolder', EqPage.Values[0]);
end;

// a game installed before, its EverQuest folder known and still whole: no need to ask again
function ShouldSkipPage(PageID: Integer): Boolean;
begin
  Result := (PageID = EqPage.ID) and (GetPreviousData('EverQuestFolder', '') <> '') and (EqIn(EqPage.Values[0]) <> '')
    and (GetArrayLength(Missing(EqIn(EqPage.Values[0]))) = 0);
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var
  Dir, List: String;
  Gone: TArrayOfString;
  I: Integer;
begin
  Result := True;
  if CurPageID <> EqPage.ID then Exit;
  Dir := EqIn(EqPage.Values[0]);
  if Dir = '' then begin
    SuppressibleMsgBox('There is no EverQuest in this folder.' + #13#10#13#10 + 'Choose the folder EverQuest is installed in: the one with eqgame.exe and the zone files (gfaydark.s3d, global_chr.s3d and the like) in it.',
      mbError, MB_OK, IDOK);
    Result := False;
    Exit;
  end;
  Gone := Missing(Dir);
  if GetArrayLength(Gone) > 0 then begin
    List := '';
    for I := 0 to GetArrayLength(Gone) - 1 do
      if I < 12 then List := List + '    ' + Gone[I] + #13#10;
    if GetArrayLength(Gone) > 12 then List := List + Format('    ... and %d more' + #13#10, [GetArrayLength(Gone) - 12]);
    SuppressibleMsgBox('This EverQuest folder is missing files the game needs:' + #13#10#13#10 + List + #13#10
      + 'EverKart is made for the classic zones as Project 1999 has them (the Titanium client''s files). Choose a folder with a full EverQuest in it.',
      mbError, MB_OK, IDOK);
    Result := False;
    Exit;
  end;
  EqPage.Values[0] := Dir;
end;

// what the builder says: "@<0..1000> <what it is making>" and "! <what went wrong>"
procedure Heard(const S: String; const Error, FirstLine: Boolean);
var
  P, N: Integer;
begin
  if Copy(S, 1, 1) = '@' then begin
    P := Pos(' ', S);
    N := StrToIntDef(Copy(S, 2, P - 2), -1);
    if N >= 0 then WizardForm.ProgressGauge.Position := N;
    if P > 0 then WizardForm.FilenameLabel.Caption := Copy(S, P + 1, MaxInt);
  end else if Copy(S, 1, 2) = '! ' then
    Said := Said + Copy(S, 3, MaxInt) + #13#10;
end;

function Build: Boolean;
var
  Code: Integer;
begin
  Said := '';
  WizardForm.StatusLabel.Caption := 'Building EverKart from your EverQuest files...';
  WizardForm.FilenameLabel.Caption := '';
  WizardForm.ProgressGauge.Style := npbstNormal;
  WizardForm.ProgressGauge.Min := 0;
  WizardForm.ProgressGauge.Max := 1000;
  WizardForm.ProgressGauge.Position := 0;
  Result := ExecAndLogOutput(ExpandConstant('{app}\python\python.exe'),
    ExpandConstant('"{app}\tools\build.py" --setup --eq "' + EqPage.Values[0] + '" --out "{app}\data"'),
    ExpandConstant('{app}'), SW_HIDE, ewWaitUntilTerminated, Code, @Heard) and (Code = 0);
  if not Result and (Said = '') then Said := Format('The builder stopped (%d).', [Code]);
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep <> ssPostInstall then Exit;
  Built := Build;
  while not Built do begin
    if SuppressibleMsgBox('EverKart could not be built:' + #13#10#13#10 + Said + #13#10 + 'Try again?', mbError, MB_RETRYCANCEL, IDCANCEL) <> IDRETRY then begin
      Problem := Said;
      Exit;
    end;
    Built := Build;
  end;
end;

// an update the game itself started (/SILENT): the game comes back once it is built
function StartAfterUpdate: Boolean;
begin
  Result := WizardSilent and Built and (ExpandConstant('{param:NOSTART|}') = '');
end;

function UpdateReadyMemo(Space, NewLine, MemoUserInfoInfo, MemoDirInfo, MemoTypeInfo, MemoComponentsInfo, MemoGroupInfo, MemoTasksInfo: String): String;
begin
  Result := 'EverQuest folder:' + NewLine + Space + EqPage.Values[0] + NewLine + NewLine + MemoDirInfo + NewLine + NewLine + MemoTasksInfo;
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  if (CurPageID = wpFinished) and (Problem <> '') then
    WizardForm.FinishedLabel.Caption := 'EverKart is installed, but it could not be built from your EverQuest files:' + #13#10#13#10 + Problem + #13#10
      + 'Run this Setup again to try once more.';
end;
