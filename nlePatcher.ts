import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { shell } from 'electron';
import { pathToFileURL } from 'url';

export const getExportExtension = (exportFormat: string, inputPath: string): string => {
  switch (exportFormat) {
    case 'after-effects':
    case 'aftereffects':
      return '.aep';
    case 'premiere':
      return '.prproj';
    case 'final-cut-pro':
    case 'resolve-fcpxml':
    case 'davinci-fcpxml':
      return '.fcpxml';
    case 'resolve':
    case 'resolve-fcp7':
    case 'davinci':
    case 'davinci-xml':
    case 'vegas':
    case 'sony-vegas':
      return '.xml';
    case 'kdenlive':
      return '.kdenlive';
    case 'shotcut':
      return '.mlt';
    case 'json':
      return '.json';
    case 'audio':
      return '.wav';
    case 'default':
    default: {
      const ext = path.extname(inputPath);
      return ext ? ext : '.mp4';
    }
  }
};

export const openTargetNLE = (exportFormat: string, filePath: string) => {
  if (!fs.existsSync(filePath)) return;

  if (process.platform === 'win32' && (exportFormat === 'after-effects' || exportFormat === 'aftereffects')) {
    const programFiles = process.env['ProgramFiles'] || 'C:\\Program Files';
    const aeCandidates = [
      path.join(programFiles, 'Adobe', 'Adobe After Effects 2025', 'Support Files', 'AfterFX.exe'),
      path.join(programFiles, 'Adobe', 'Adobe After Effects 2024', 'Support Files', 'AfterFX.exe'),
      path.join(programFiles, 'Adobe', 'Adobe After Effects 2023', 'Support Files', 'AfterFX.exe'),
      path.join(programFiles, 'Adobe', 'Adobe After Effects', 'Support Files', 'AfterFX.exe'),
    ];
    const jsxPath = filePath.endsWith('.aep') ? filePath.replace(/\.aep$/i, '.jsx') : filePath;
    const targetScript = fs.existsSync(jsxPath) ? jsxPath : filePath;
    const runArgs = targetScript.endsWith('.jsx') ? ['-r', targetScript] : [filePath];
    for (const aeExec of aeCandidates) {
      if (fs.existsSync(aeExec)) {
        try {
          spawnSync(aeExec, runArgs, { stdio: 'ignore' });
          return;
        } catch {}
      }
    }
  }

  if (process.platform === 'win32' && (exportFormat === 'vegas' || exportFormat === 'sony-vegas')) {
    const programFiles = process.env['ProgramFiles'] || 'C:\\Program Files';
    const vegasCandidates = [
      path.join(programFiles, 'VEGAS', 'VEGAS Pro 22.0', 'vegas220.exe'),
      path.join(programFiles, 'VEGAS', 'VEGAS Pro 21.0', 'vegas210.exe'),
      path.join(programFiles, 'VEGAS', 'VEGAS Pro 20.0', 'vegas200.exe'),
      path.join(programFiles, 'VEGAS', 'VEGAS Pro 19.0', 'vegas190.exe'),
      path.join(programFiles, 'VEGAS', 'VEGAS Pro 18.0', 'vegas180.exe'),
      path.join(programFiles, 'Sony', 'Vegas Pro 13.0', 'vegas130.exe'),
    ];
    for (const vExec of vegasCandidates) {
      if (fs.existsSync(vExec)) {
        try {
          spawnSync(vExec, [filePath], { stdio: 'ignore' });
          return;
        } catch {}
      }
    }
  }

  if (process.platform === 'darwin') {
    let candidateBundleIds: string[] = [];
    let candidateApps: string[] = [];

    if (exportFormat === 'after-effects' || exportFormat === 'aftereffects') {
      candidateBundleIds = [
        'com.adobe.AfterEffects.25',
        'com.adobe.AfterEffects.24',
        'com.adobe.AfterEffects.23',
        'com.adobe.AfterEffects',
      ];
      candidateApps = [
        'Adobe After Effects 2025',
        'Adobe After Effects 2024',
        'Adobe After Effects 2023',
        'Adobe After Effects',
        'After Effects',
        '/Applications/Adobe After Effects 2025/Adobe After Effects 2025.app',
        '/Applications/Adobe After Effects 2024/Adobe After Effects 2024.app',
      ];
    } else if (exportFormat === 'resolve' || exportFormat === 'davinci' || exportFormat === 'resolve-fcp7') {
      candidateBundleIds = [
        'com.blackmagic-design.DaVinciResolveLite',
        'com.blackmagic-design.DaVinciResolve',
        'com.blackmagic-design.DaVinciResolveStudio',
      ];
      candidateApps = [
        'DaVinci Resolve',
        'DaVinci Resolve Studio',
        '/Applications/DaVinci Resolve.app',
        '/Applications/DaVinci Resolve/DaVinci Resolve.app',
        '/Applications/DaVinci Resolve Studio.app',
      ];
    } else if (exportFormat === 'premiere') {
      candidateBundleIds = [
        'com.adobe.PremierePro.25',
        'com.adobe.PremierePro.24',
        'com.adobe.PremierePro',
      ];
      candidateApps = [
        'Adobe Premiere Pro',
        'Adobe Premiere Pro 2025',
        'Adobe Premiere Pro 2024',
        'Adobe Premiere Pro 2023',
        'Premiere Pro',
        '/Applications/Adobe Premiere Pro 2025/Adobe Premiere Pro 2025.app',
        '/Applications/Adobe Premiere Pro 2024/Adobe Premiere Pro 2024.app',
      ];
    } else if (exportFormat === 'final-cut-pro') {
      candidateBundleIds = [
        'com.apple.FinalCutApp',
        'com.apple.FinalCut',
      ];
      candidateApps = [
        'Final Cut Pro Creator Studio',
        'Final Cut Pro',
        '/Applications/Final Cut Pro Creator Studio.app',
        '/Applications/Final Cut Pro.app',
      ];
    } else if (exportFormat === 'shotcut') {
      candidateBundleIds = ['com.shotcut.Shotcut'];
      candidateApps = ['Shotcut', '/Applications/Shotcut.app'];
    } else if (exportFormat === 'kdenlive') {
      candidateBundleIds = ['org.kde.kdenlive'];
      candidateApps = ['kdenlive', 'Kdenlive', '/Applications/kdenlive.app'];
    }

    const isAe = exportFormat === 'after-effects' || exportFormat === 'aftereffects';
    const jsxPath = filePath.endsWith('.aep') ? filePath.replace(/\.aep$/i, '.jsx') : filePath;
    const targetToOpen = isAe && fs.existsSync(jsxPath) ? jsxPath : filePath;

    for (const bundleId of candidateBundleIds) {
      try {
        const run = spawnSync('open', ['-b', bundleId, targetToOpen]);
        if (run.status === 0) return;
      } catch {}
    }

    for (const appName of candidateApps) {
      try {
        const run = spawnSync('open', ['-a', appName, targetToOpen]);
        if (run.status === 0) return;
      } catch {}
    }
  }

  shell.openPath(filePath).catch((err) => {
    console.error('Error opening exported file with shell.openPath:', err);
  });
};

export const fixXmlForDaVinciAndPremiere = (
  xmlPath: string,
  crossDissolveDuration?: number,
  audioTrackMode?: 'mix' | 'separate'
) => {
  try {
    if (!fs.existsSync(xmlPath)) return;
    let content = fs.readFileSync(xmlPath, 'utf8');

    const outMatches = [...content.matchAll(/<out>(\d+)<\/out>/g)].map((m) => parseInt(m[1], 10));
    const maxOut = outMatches.length > 0 ? Math.max(...outMatches) : 0;

    content = content.replace(/<pathurl>(.*?)<\/pathurl>/g, (match, p1) => {
      let rawPath = p1.trim();
      try {
        if (rawPath.startsWith('file://localhost/')) {
          rawPath = decodeURI(rawPath.replace('file://localhost', ''));
        } else if (rawPath.startsWith('file:///')) {
          rawPath = decodeURI(rawPath.replace('file://', ''));
        }
        const encoded = pathToFileURL(rawPath)
          .toString()
          .replace('file:///', 'file://localhost/')
          .replace(/\(/g, '%28')
          .replace(/\)/g, '%29');
        return `<pathurl>${encoded}</pathurl>`;
      } catch {
        return match;
      }
    });

    content = content.replace(/<duration>\s*<\/duration>/g, '');

    if (maxOut > 0) {
      content = content.replace(/(<file\s+id="[^"]+">)([\s\S]*?)(<\/file>)/g, (match, openTag, body, closeTag) => {
        let cleanBody = body.replace(/<duration>\d+<\/duration>/g, '');
        cleanBody = cleanBody.replace(/(<pathurl>[^<]+<\/pathurl>)/, `$1\n              <duration>${maxOut}</duration>`);
        return openTag + cleanBody + closeTag;
      });
    }

    content = content.replace(/<media-rep\s+src="([^"]+)"/g, (match, p1) => {
      let rawSrc = p1.trim();
      try {
        if (rawSrc.startsWith('file:///')) {
          rawSrc = decodeURI(rawSrc.replace('file://', ''));
        }
        const encoded = pathToFileURL(rawSrc)
          .toString()
          .replace(/\(/g, '%28')
          .replace(/\)/g, '%29');
        return `<media-rep src="${encoded}"`;
      } catch {
        return match;
      }
    });

    content = content.replace(/<fcpxml\s+version="1\.11">/g, '<fcpxml version="1.10">');

    content = content.replace(/<project name="([^"]+)">/g, (match, p1) => {
      if (!p1.includes('TrimBin')) {
        return `<project name="${p1} (TrimBin)">`;
      }
      return match;
    });

    if (audioTrackMode === 'mix') {
      content = content.replace(/explodedTracks="true"/g, 'explodedTracks="false"');
    }

    if (crossDissolveDuration && crossDissolveDuration > 0 && xmlPath.endsWith('.xml')) {
      try {
        const timebaseMatch = content.match(/<timebase>(\d+(?:\.\d+)?)/);
        const fps = timebaseMatch ? parseFloat(timebaseMatch[1]) : 30.0;
        const halfTransFrames = Math.max(1, Math.round((crossDissolveDuration * fps) / 2));

        // Inject Cross Dissolve transition items between contiguous video clipitems
        content = content.replace(/(<video>[\s\S]*?<track>)([\s\S]*?)(<\/track>[\s\S]*?<\/video>)/, (match, prefix, trackBody, suffix) => {
          const clipItemRegex = /<clipitem[^>]*>[\s\S]*?<\/clipitem>/g;
          const clips = [...trackBody.matchAll(clipItemRegex)].map(m => m[0]);
          if (clips.length <= 1) return match;

          let newTrackBody = '';
          for (let i = 0; i < clips.length; i++) {
            newTrackBody += clips[i];
            if (i < clips.length - 1) {
              const currentEndMatch = clips[i].match(/<end>(\d+)<\/end>/);
              const nextStartMatch = clips[i + 1].match(/<start>(\d+)<\/start>/);
              if (currentEndMatch && nextStartMatch) {
                const cutPoint = parseInt(currentEndMatch[1], 10);
                const nextStart = parseInt(nextStartMatch[1], 10);
                if (cutPoint === nextStart) {
                  const tStart = Math.max(0, cutPoint - halfTransFrames);
                  const tEnd = cutPoint + halfTransFrames;
                  newTrackBody += `\n        <transitionitem>\n          <start>${tStart}</start>\n          <end>${tEnd}</end>\n          <alignment>center</alignment>\n          <effect>\n            <name>Cross Dissolve</name>\n            <effectid>Cross Dissolve</effectid>\n            <effecttype>transition</effecttype>\n            <mediatype>video</mediatype>\n          </effect>\n        </transitionitem>`;
                }
              }
            }
          }
          return prefix + newTrackBody + suffix;
        });
      } catch (transErr) {
        console.warn('Could not inject transition items:', transErr);
      }
    }

    fs.writeFileSync(xmlPath, content, 'utf8');
  } catch (err) {
    console.error('Error fixing XML/FCPXML for DaVinci/Premiere:', err);
  }
};

export const fixKdenliveProject = (kdenlivePath: string) => {
  try {
    if (!fs.existsSync(kdenlivePath)) return;
    let content = fs.readFileSync(kdenlivePath, 'utf8');

    let totalDuration = '00:00:00.000';
    const projMatch = content.match(/<tractor\s+[^>]*\bout="([0-9:.]+)"[^>]*>\s*<property\s+name="kdenlive:projectTractor">1<\/property>/) ||
                      content.match(/<property\s+name="kdenlive:projectTractor">1<\/property>[\s\S]*?<track\s+[^>]*\bout="([0-9:.]+)"/);
    if (projMatch) {
      totalDuration = projMatch[1];
    } else {
      const allOuts = [...content.matchAll(/out="(\d{2}:\d{2}:\d{2}\.\d+)"/g)].map(m => m[1]);
      if (allOuts.length > 0) {
        allOuts.sort();
        totalDuration = allOuts[allOuts.length - 1];
      }
    }

    if (totalDuration !== '00:00:00.000') {
      const uuidMatch = content.match(/<property\s+name="kdenlive:uuid">({[^}]+})<\/property>/) ||
                        content.match(/<property\s+name="kdenlive:docproperties\.uuid">({[^}]+})<\/property>/);
      if (uuidMatch) {
        const seqUuid = uuidMatch[1];
        const escapedUuid = seqUuid.replace(/[{}]/g, '\\$&');

        const tractorRegex = new RegExp(`(<tractor\\s+id="${escapedUuid}"\\s+out=")[0-9:.]+(\")`);
        content = content.replace(tractorRegex, `$1${totalDuration}$2`);

        const entryRegex = new RegExp(`(<entry\\s+producer="${escapedUuid}"\\s+out=")[0-9:.]+(\")`);
        content = content.replace(entryRegex, `$1${totalDuration}$2`);

        if (!content.includes('kdenlive:docproperties.activeTimeline')) {
          const activeProps = `    <property name="kdenlive:docproperties.activeTimeline">${seqUuid}</property>\n    <property name="kdenlive:docproperties.activetimeline">${seqUuid}</property>\n    <property name="kdenlive:docproperties.timelines">${seqUuid}</property>\n    <property name="kdenlive:docproperties.activeTrack">1</property>`;
          content = content.replace(
            new RegExp(`(<property\\s+name="kdenlive:docproperties\\.uuid">${escapedUuid}<\\/property>)`),
            `$1\n${activeProps}`
          );
        }

        if (!content.includes('kdenlive:sequenceproperties.activeTrack')) {
          const seqProps = `    <property name="kdenlive:sequenceproperties.activeTrack">1</property>\n    <property name="kdenlive:sequenceproperties.tracksCount">2</property>\n    <property name="kdenlive:sequenceproperties.hasAudio">1</property>\n    <property name="kdenlive:sequenceproperties.hasVideo">1</property>\n    <property name="kdenlive:timeline_active">1</property>\n    <property name="kdenlive:producer_type">17</property>`;
          content = content.replace(
            /(<property\s+name="kdenlive:clipname">Sequence 1<\/property>)/,
            `$1\n${seqProps}`
          );
        }
      }
    }

    fs.writeFileSync(kdenlivePath, content, 'utf8');
  } catch (err) {
    console.error('Error fixing Kdenlive project XML:', err);
  }
};

export const fixShotcutProject = (mltPath: string) => {
  try {
    if (!fs.existsSync(mltPath)) return;
    let content = fs.readFileSync(mltPath, 'utf8');

    const tractorMatch = content.match(/<tractor\s+id="([^"]+)"/);
    const mainTractor = tractorMatch ? tractorMatch[1] : 'tractor0';

    content = content.replace(/(<mlt\b[^>]*\bproducer=")main_bin(")/, `$1${mainTractor}$2`);
    content = content.replace(/<entry\s+producer="([^"]+)"([^>]*)>1<\/entry>/g, '<entry producer="$1"$2 />');

    const chains = [...content.matchAll(/<chain\s+id="([^"]+)"/g)].map((m) => m[1]);
    if (chains.length > 0) {
      const binEntries = chains.map((c) => `    <entry producer="${c}" />`).join('\n');
      content = content.replace(/(<playlist\s+id="main_bin">\s*<property\s+name="xml_retain">1<\/property>)(\s*<\/playlist>)/, `$1\n${binEntries}$2`);
    }

    fs.writeFileSync(mltPath, content, 'utf8');
  } catch (err) {
    console.error('Error fixing Shotcut MLT project XML:', err);
  }
};

export interface AeCutSegment {
  inSec: number;
  outSec: number;
  speed?: number;
}

export function computeKeptSegmentsFromCuts(
  cuts: Array<{ start: number; end: number; action?: string; speed?: number; reason?: string }>,
  totalDuration: number,
  silenceAction: 'cut' | 'speedup' = 'cut',
  speedFactor: number = 4.0
): AeCutSegment[] {
  const sortedCuts = [...cuts]
    .filter((c) => !isNaN(c.start) && !isNaN(c.end) && c.end > c.start)
    .sort((a, b) => a.start - b.start);

  const mergedCuts: { start: number; end: number; speed: number; isCut: boolean }[] = [];
  for (const cut of sortedCuts) {
    const isCutAction = cut.action === 'cut' || cut.reason === 'deleted_clip' || (silenceAction === 'cut' && cut.action !== 'speedup');
    const isSpeedup = !isCutAction && (cut.action === 'speedup' || silenceAction === 'speedup');
    const speed = isSpeedup ? (cut.speed || speedFactor || 4.0) : 99999.0;

    if (mergedCuts.length === 0) {
      mergedCuts.push({ start: cut.start, end: cut.end, speed, isCut: isCutAction });
    } else {
      const prev = mergedCuts[mergedCuts.length - 1];
      if (cut.start <= prev.end && prev.isCut === isCutAction && prev.speed === speed) {
        prev.end = Math.max(prev.end, cut.end);
      } else {
        mergedCuts.push({ start: cut.start, end: cut.end, speed, isCut: isCutAction });
      }
    }
  }

  const segments: AeCutSegment[] = [];
  let currentTime = 0;

  for (const cut of mergedCuts) {
    const cutStart = Math.min(totalDuration, Math.max(0, cut.start));
    const cutEnd = Math.min(totalDuration, Math.max(cutStart, cut.end));

    if (cutStart > currentTime + 0.001) {
      // Kept section at normal speed
      segments.push({ inSec: currentTime, outSec: cutStart, speed: 1.0 });
    }

    if (cutEnd > cutStart + 0.001) {
      if (!cut.isCut) {
        // Speedup kept section
        segments.push({ inSec: cutStart, outSec: cutEnd, speed: cut.speed });
      }
    }

    currentTime = Math.max(currentTime, cutEnd);
  }

  if (currentTime < totalDuration - 0.001) {
    segments.push({ inSec: currentTime, outSec: totalDuration, speed: 1.0 });
  }

  return segments;
}

export function generateAfterEffectsJsx(
  inputFile: string,
  segments: AeCutSegment[],
  meta: {
    duration?: number;
    fps?: number;
    width?: number;
    height?: number;
    aepPath?: string;
  }
): string {
  const normInputPath = path.resolve(inputFile);
  const safeMediaPath = normInputPath.replace(/\\/g, '/');
  const baseName = path.basename(inputFile, path.extname(inputFile));
  const safeCompName = `TrimBin - ${baseName}`.replace(/["\\]/g, '');

  const fps = meta.fps && meta.fps > 0 ? meta.fps : 30;
  const width = meta.width && meta.width > 0 ? meta.width : 1920;
  const height = meta.height && meta.height > 0 ? meta.height : 1080;

  const validSegments = segments
    .filter((s) => !isNaN(s.inSec) && !isNaN(s.outSec) && s.outSec > s.inSec)
    .map((s) => ({
      inSec: Math.round(s.inSec * 1000) / 1000,
      outSec: Math.round(s.outSec * 1000) / 1000,
      speed: s.speed && s.speed > 0 ? s.speed : 1.0,
    }));

  const segsJson = JSON.stringify(validSegments.map((s) => [s.inSec, s.outSec, s.speed]));

  return `// =========================================================================
// TrimBin - Adobe After Effects Sequence Importer
// Generated: ${new Date().toISOString()}
// Source Media: ${safeMediaPath}
// Total Segments: ${validSegments.length}
// =========================================================================
(function() {
  app.beginUndoGroup("TrimBin Cut Import");

  var mediaPath = "${safeMediaPath}";
  var mediaFile = new File(mediaPath);

  if (!mediaFile.exists) {
    alert("TrimBin Error: Source file not found:\\n" + mediaPath, "TrimBin");
    app.endUndoGroup();
    return;
  }

  var project = app.project;
  if (!project) {
    project = app.newProject();
  }

  // Find or import footage item
  var footageItem = null;
  for (var i = 1; i <= project.numItems; i++) {
    var item = project.item(i);
    if (item instanceof FootageItem && item.file && item.file.fsName === mediaFile.fsName) {
      footageItem = item;
      break;
    }
  }

  if (!footageItem) {
    try {
      footageItem = project.importFile(new ImportOptions(mediaFile));
    } catch (err) {
      alert("TrimBin Error: Failed to import footage:\\n" + err.toString(), "TrimBin");
      app.endUndoGroup();
      return;
    }
  }

  var compWidth = footageItem.width > 0 ? footageItem.width : ${width};
  var compHeight = footageItem.height > 0 ? footageItem.height : ${height};
  var pixelAspect = footageItem.pixelAspect > 0 ? footageItem.pixelAspect : 1.0;
  var compFrameRate = footageItem.frameRate > 0 ? footageItem.frameRate : ${fps};

  // Segments format: [ [inSec, outSec, speed], ... ]
  var rawSegments = ${segsJson};

  var totalDuration = 0;
  for (var s = 0; s < rawSegments.length; s++) {
    var inS = rawSegments[s][0];
    var outS = rawSegments[s][1];
    var spd = rawSegments[s][2] || 1.0;
    var rawDur = outS - inS;
    if (rawDur > 0) {
      totalDuration += (rawDur / spd);
    }
  }

  if (totalDuration <= 0) {
    alert("TrimBin: No segments to assemble.", "TrimBin");
    app.endUndoGroup();
    return;
  }

  var compName = "${safeCompName}";
  var comp = project.items.addComp(compName, compWidth, compHeight, pixelAspect, totalDuration, compFrameRate);

  var compTime = 0;
  for (var j = 0; j < rawSegments.length; j++) {
    var segIn = rawSegments[j][0];
    var segOut = rawSegments[j][1];
    var segSpeed = rawSegments[j][2] || 1.0;
    var segDur = segOut - segIn;
    if (segDur <= 0.001) continue;

    var layer = comp.layers.add(footageItem);
    var targetDur = segDur / segSpeed;

    if (segSpeed !== 1.0) {
      layer.stretch = 100 / segSpeed;
    }

    layer.startTime = compTime - (segIn / segSpeed);
    layer.inPoint = compTime;
    layer.outPoint = compTime + targetDur;
    layer.name = "${baseName} [" + (j + 1) + "]";

    compTime += targetDur;
  }

  if (comp.openInViewer) {
    comp.openInViewer();
  }

  ${meta.aepPath ? `
  try {
    var aepSaveFile = new File("${meta.aepPath.replace(/\\/g, '/')}");
    project.save(aepSaveFile);
  } catch (saveErr) {}
  ` : ''}

  app.endUndoGroup();
})();
`;
}

