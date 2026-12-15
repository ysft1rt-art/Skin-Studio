[Setup]
AppId={{DC6B0D9C-242D-4CF6-81EB-2EF01E893882}
AppName=Skin Studio
AppVersion=0.6.5
AppPublisher=Skin Studio
DefaultDirName={localappdata}\Programs\Skin Studio
DefaultGroupName=Skin Studio
DisableProgramGroupPage=yes
UsePreviousTasks=no
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=lowest
OutputDir=..\release
OutputBaseFilename=Skin-Studio-0.6.5-Setup
SetupIconFile=studio.ico
UninstallDisplayIcon={app}\Skin Studio.exe
Compression=lzma2/fast
SolidCompression=yes
WizardStyle=modern
SetupMutex=Local\SkinStudioSetup-DC6B0D9C
SetupLogging=yes
CloseApplications=no
RestartApplications=no
Uninstallable=not PortableMode
CreateUninstallRegKey=not PortableMode
UsePreviousAppDir=yes

[Languages]
Name: "turkish"; MessagesFile: "compiler:Languages\Turkish.isl"

[Registry]
Root: HKCU; Subkey: "Software\Skin Studio"; ValueType: string; ValueName: "InstallDir"; ValueData: "{app}"; Flags: uninsdeletevalue uninsdeletekeyifempty; Check: not PortableMode

[Tasks]
Name: desktopicon; GroupDescription: "Kısayollar"; Description: "Masaüstü kısayolu oluştur"; Flags: unchecked

[Files]
Source: "..\release\app\Skin Studio.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\release\app\node.exe"; DestDir: "{app}"; Flags: ignoreversion; Check: NeedsRuntime
Source: "..\release\app\*.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\release\app\*.txt"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\release\app\setup-mcp.mjs"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\release\app\src\*.mjs"; DestDir: "{app}\src"; Flags: ignoreversion
Source: "..\dist\*"; DestDir: "{app}\dist"; Flags: ignoreversion recursesubdirs

[Icons]
Name: "{group}\Skin Studio"; Filename: "{app}\Skin Studio.exe"; Check: not PortableMode
Name: "{userdesktop}\Skin Studio"; Filename: "{app}\Skin Studio.exe"; Tasks: desktopicon; Check: not PortableMode

[UninstallRun]
Filename: "{app}\node.exe"; Parameters: """{app}\src\connect.mjs"" remove codex claude antigravity cursor pi kimi deepseek gemini opencode"; Flags: runhidden waituntilterminated skipifdoesntexist; RunOnceId: "SkinStudioMCP"

[Run]
Filename: "{app}\Skin Studio.exe"; Description: "Skin Studio"; Flags: nowait postinstall skipifsilent
[Code]
function OpenFileForCheck(Name: String; Access, Share, Security, Disposition, Flags, Template: Integer): Integer;
 external 'CreateFileW@kernel32.dll stdcall';
function CloseCheckHandle(Handle: Integer): Boolean;
 external 'CloseHandle@kernel32.dll stdcall';

function CanReplace(Path: String): Boolean;
var Handle: Integer;
begin
 Result := True;
 if not FileExists(Path) then Exit;
 { GENERIC_WRITE, share read/write/delete, OPEN_EXISTING. Never truncate. }
 Handle := OpenFileForCheck(Path, $40000000, 7, 0, 3, 0, 0);
 Result := Handle <> -1;
 if Result then CloseCheckHandle(Handle);
end;

function NeedsRuntime: Boolean;
var Path: String;
begin
 Path := ExpandConstant('{app}\node.exe');
 Result := True;
 if FileExists(Path) then
   try
     Result := CompareText(GetSHA256OfFile(Path), '{#GetSHA256OfFile("..\release\app\node.exe")}') <> 0;
   except
     Log(GetExceptionMessage);
   end;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var AppPath: String; Installed, Incoming: Int64;
begin
 Result := '';
 AppPath := ExpandConstant('{app}\Skin Studio.exe');
 if GetPackedVersion(AppPath, Installed) and
    StrToVersion('{#GetFileVersion("..\release\app\Skin Studio.exe")}', Incoming) and
    (ComparePackedVersion(Installed, Incoming) > 0) then
   Result := 'Bu klasörde daha yeni bir Skin Studio sürümü var. Güncel kurulum paketini kullanın.'
 else if not CanReplace(AppPath) then
   Result := 'Skin Studio.exe kullanımda veya yazılamıyor. Çalışmanızı kaydedip Skin Studio’yu kapatın ve tekrar deneyin.'
 else if NeedsRuntime then begin
   if not CanReplace(ExpandConstant('{app}\node.exe')) then
     Result := 'node.exe güncellenemiyor. Skin Studio MCP bağlantısını kullanan ajanları kapatıp tekrar deneyin.';
 end else Log('Skin Studio: identical node.exe, keeping installed runtime.');
 if Result <> '' then Log(Result);
end;

function PortableMode: Boolean;
begin
 Result := ExpandConstant('{param:PORTABLE|0}') = '1';
end;
