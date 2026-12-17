#!/usr/bin/env python3
"""Maakt de iOS-opdracht (Shortcut) "Recepttekst": kies foto's → tekst eruit halen → naar klembord.
In de app: Nieuw → Uit foto's → Plak.

Gebruik: python3 tools/maak_opdracht.py <uitvoermap>
Schrijft Recepttekst-unsigned.shortcut en ondertekent die (shortcuts sign) tot Recepttekst.shortcut.
"""
import os
import plistlib
import subprocess
import sys
import uuid


def uid():
    return str(uuid.uuid4()).upper()


def uitvoer(uuid_, naam):
    return {'Value': {'OutputUUID': uuid_, 'Type': 'ActionOutput', 'OutputName': naam},
            'WFSerializationType': 'WFTextTokenAttachment'}


def variabele(naam):
    return {'Value': {'Type': 'Variable', 'VariableName': naam}, 'WFSerializationType': 'WFTextTokenAttachment'}


def actie(ident, **params):
    return {'WFWorkflowActionIdentifier': ident, 'WFWorkflowActionParameters': params}


def main():
    map_ = sys.argv[1]
    foto, tekst, herhaal, samen, groep = uid(), uid(), uid(), uid(), uid()
    acties = [
        actie('is.workflow.actions.selectphoto', UUID=foto, WFSelectMultiplePhotos=True),
        actie('is.workflow.actions.repeat.each', GroupingIdentifier=groep, WFControlFlowMode=0,
              WFInput=uitvoer(foto, 'Foto’s')),
        actie('is.workflow.actions.extracttextfromimage', UUID=tekst, WFImage=variabele('Repeat Item')),
        actie('is.workflow.actions.repeat.each', GroupingIdentifier=groep, WFControlFlowMode=2, UUID=herhaal),
        actie('is.workflow.actions.text.combine', UUID=samen, WFTextSeparator='Custom', WFTextCustomSeparator='\n\n',
              text=uitvoer(herhaal, 'Herhaalresultaten')),
        actie('is.workflow.actions.setclipboard', WFInput=uitvoer(samen, 'Gecombineerde tekst')),
        actie('is.workflow.actions.notification', WFNotificationActionTitle='Recepttekst gekopieerd',
              WFNotificationActionBody='Open Recepten → Nieuw → Uit foto’s en tik op Plak.'),
    ]
    opdracht = {
        'WFWorkflowActions': acties,
        'WFWorkflowClientVersion': '2605.0.5',
        'WFWorkflowMinimumClientVersion': 900,
        'WFWorkflowMinimumClientVersionString': '900',
        'WFWorkflowIcon': {'WFWorkflowIconStartColor': 4282601983, 'WFWorkflowIconGlyphNumber': 59511},
        'WFWorkflowImportQuestions': [],
        'WFWorkflowInputContentItemClasses': ['WFImageContentItem'],
        'WFWorkflowTypes': ['ActionExtension'],
        'WFWorkflowHasShortcutInputVariables': False,
        'WFQuickActionSurfaces': [],
    }
    ongetekend = os.path.join(map_, 'Recepttekst-unsigned.shortcut')
    getekend = os.path.join(map_, 'Recepttekst.shortcut')
    with open(ongetekend, 'wb') as f:
        plistlib.dump(opdracht, f, fmt=plistlib.FMT_BINARY)
    r = subprocess.run(['shortcuts', 'sign', '--mode', 'anyone', '--input', ongetekend, '--output', getekend],
                       capture_output=True, text=True)
    print(r.stdout, r.stderr)
    if r.returncode == 0 and os.path.exists(getekend):
        os.remove(ongetekend)
        print('Klaar:', getekend)
    else:
        sys.exit('Ondertekenen mislukt')


if __name__ == '__main__':
    main()
