#!/usr/bin/env python3
"""Maakt de iOS-opdrachten (Shortcuts) voor de receptenapp en ondertekent ze (shortcuts sign):

- "Recept herkennen": kies foto's → tekst eruit → Apple Intelligence maakt er een recept (JSON) van → klembord.
- "Recepttekst": kies foto's → tekst eruit → klembord (voor apparaten zonder Apple Intelligence).

In de app: Nieuw → Uit foto's → Plak → Indelen.
Gebruik: python3 tools/maak_opdracht.py <uitvoermap>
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


PROMPT = (
    "Hieronder staat tekst die met tekstherkenning uit foto's van een recept is gehaald "
    "(uit een kookboek, tijdschrift of handgeschreven). Maak er één recept van en antwoord "
    "ALLEEN met JSON, zonder uitleg en zonder opmaak, in precies deze vorm:\n"
    '{"titel": "", "personen": 4, "tijd": 30, "categorie": "", "tags": [], "beschrijving": "", '
    '"ingredienten": ["200 g bloem"], "stappen": ["…"], "bron": ""}\n\n'
    "Regels:\n"
    "- Alles in het Nederlands.\n"
    "- ingredienten: één ingrediënt per item, als 'hoeveelheid eenheid naam' (eenheden: g, kg, ml, l, el, tl, snufje, stuks). "
    "Een tussenkopje zoals 'Voor de saus:' mag als eigen item, eindigend op een dubbele punt.\n"
    "- stappen: de bereiding in de juiste volgorde, één stap per item.\n"
    "- categorie: precies één van Voorgerecht, Hoofdgerecht, Bijgerecht, Soep, Salade, Nagerecht, Bakken, Ontbijt & lunch, Overig.\n"
    "- personen en tijd (in minuten) als getal, of null als het er niet staat.\n"
    "- bron: de naam van het kookboek of tijdschrift als die in de tekst staat, anders leeg.\n"
    "- Verzin niets wat niet in de tekst staat. Negeer paginanummers, kopteksten en stukjes van andere recepten.\n\n"
    "Tekst:\n"
)


def tekst_met_variabele(tekst, uuid_, naam):
    """Tekst met één ingevoegde actie-uitvoer aan het eind (posities in UTF-16, zoals Opdrachten verwacht)."""
    pos = len(tekst.encode('utf-16-le')) // 2
    return {'Value': {'string': tekst + '￼',
                      'attachmentsByRange': {f'{{{pos}, 1}}': {'OutputUUID': uuid_, 'Type': 'ActionOutput', 'OutputName': naam}}},
            'WFSerializationType': 'WFTextTokenString'}


def tekst_uit_fotos():
    foto, tekst, herhaal, samen, groep = uid(), uid(), uid(), uid(), uid()
    acties = [
        actie('is.workflow.actions.selectphoto', UUID=foto, WFSelectMultiplePhotos=True),
        actie('is.workflow.actions.repeat.each', GroupingIdentifier=groep, WFControlFlowMode=0,
              WFInput=uitvoer(foto, 'Foto’s')),
        actie('is.workflow.actions.extracttextfromimage', UUID=tekst, WFImage=variabele('Repeat Item')),
        actie('is.workflow.actions.repeat.each', GroupingIdentifier=groep, WFControlFlowMode=2, UUID=herhaal),
        actie('is.workflow.actions.text.combine', UUID=samen, WFTextSeparator='Custom', WFTextCustomSeparator='\n\n',
              text=uitvoer(herhaal, 'Herhaalresultaten')),
    ]
    return acties, samen


def opdracht(acties, kleur, symbool):
    return {
        'WFWorkflowActions': acties,
        'WFWorkflowClientVersion': '2605.0.5',
        'WFWorkflowMinimumClientVersion': 900,
        'WFWorkflowMinimumClientVersionString': '900',
        'WFWorkflowIcon': {'WFWorkflowIconStartColor': kleur, 'WFWorkflowIconGlyphNumber': symbool},
        'WFWorkflowImportQuestions': [],
        'WFWorkflowInputContentItemClasses': ['WFImageContentItem'],
        'WFWorkflowTypes': ['ActionExtension'],
        'WFWorkflowHasShortcutInputVariables': False,
        'WFQuickActionSurfaces': [],
    }


def bewaar(map_, naam, inhoud):
    ongetekend = os.path.join(map_, f'{naam}-unsigned.shortcut')
    getekend = os.path.join(map_, f'{naam}.shortcut')
    with open(ongetekend, 'wb') as f:
        plistlib.dump(inhoud, f, fmt=plistlib.FMT_BINARY)
    r = subprocess.run(['shortcuts', 'sign', '--mode', 'anyone', '--input', ongetekend, '--output', getekend],
                       capture_output=True, text=True)
    if r.returncode == 0 and os.path.exists(getekend):
        os.remove(ongetekend)
        print('Klaar:', getekend)
    else:
        sys.exit(f'Ondertekenen van {naam} mislukt: {r.stderr}')


def main():
    map_ = sys.argv[1]

    # Recepttekst: alleen tekst naar het klembord
    acties, samen = tekst_uit_fotos()
    acties += [
        actie('is.workflow.actions.setclipboard', WFInput=uitvoer(samen, 'Gecombineerde tekst')),
        actie('is.workflow.actions.notification', WFNotificationActionTitle='Recepttekst gekopieerd',
              WFNotificationActionBody='Open Recepten → Nieuw → Uit foto’s en tik op Plak.'),
    ]
    bewaar(map_, 'Recepttekst', opdracht(acties, 4282601983, 59511))

    # Recept herkennen: tekst → Apple Intelligence → recept als JSON naar het klembord
    acties, samen = tekst_uit_fotos()
    model = uid()
    acties += [
        actie('is.workflow.actions.askllm', UUID=model, WFGenerativeResultType='Text',
              WFLLMPrompt=tekst_met_variabele(PROMPT, samen, 'Gecombineerde tekst')),
        actie('is.workflow.actions.setclipboard', WFInput=uitvoer(model, 'Antwoord')),
        actie('is.workflow.actions.notification', WFNotificationActionTitle='Recept herkend',
              WFNotificationActionBody='Open Recepten → Nieuw → Uit foto’s, tik op Plak en dan op Indelen.'),
    ]
    bewaar(map_, 'Recept herkennen', opdracht(acties, 4251333119, 59446))


if __name__ == '__main__':
    main()
