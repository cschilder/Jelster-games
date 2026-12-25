# -*- coding: utf-8 -*-
"""Schuifpuzzel: de spelregels, los van de webserver.

Het bord is een vierkant van ``size`` bij ``size`` vakjes. In ``cells`` staat
per vakje (van linksboven naar rechtsonder) welke tegel er ligt; ``0`` is het
lege vakje (het gat). Opgelost is: 1, 2, 3, ... en het gat rechtsonder.

Een zet is: tik op een tegel in dezelfde rij of kolom als het gat. Alle
tegels tussen die tegel en het gat schuiven dan een vakje op. Elke tegel die
verschuift telt als een zet (een rij van drie tegels schuiven = 3 zetten).
"""


def solved_cells(size):
    """De opgeloste stand: 1, 2, ..., en het gat (0) als laatste."""
    return list(range(1, size * size)) + [0]


def is_solved(cells):
    return all(cells[i] == i + 1 for i in range(len(cells) - 1)) and cells[-1] == 0


def is_solvable(cells, size):
    """Kan deze stand met schuiven opgelost worden?

    Precies de helft van alle mogelijke standen kan dat. De bekende regel:
    tel hoe vaak een hogere tegel voor een lagere ligt ("inversies").
    - oneven bord (3x3, 5x5): dat aantal moet even zijn;
    - even bord (4x4): tel er de rij van het gat bij op (van onderen geteld,
      onderste rij = 1); de som moet oneven zijn.
    """
    tiles = [t for t in cells if t]
    inversions = 0
    for i in range(len(tiles)):
        for j in range(i + 1, len(tiles)):
            if tiles[i] > tiles[j]:
                inversions += 1
    if size % 2 == 1:
        return inversions % 2 == 0
    row_from_bottom = size - cells.index(0) // size
    return (inversions + row_from_bottom) % 2 == 1


def distance(cells, size):
    """Hoe ver liggen de tegels samen van hun plek? (in vakjes geteld)

    Elke zet schuift een tegel een vakje op, dus een puzzel met afstand 12
    kost minstens 12 zetten. Zo weten we zeker dat een puzzel niet "bijna
    af" begint.
    """
    total = 0
    for index, tile in enumerate(cells):
        if tile:
            home = tile - 1
            total += abs(home // size - index // size) + abs(home % size - index % size)
    return total


def shuffled_cells(size, rng, min_distance=0):
    """Een geschudde stand die zeker oplosbaar is en niet al opgelost.

    Met ``min_distance`` worden te makkelijke standen overgeslagen (zie
    ``distance``). Die waarde moet ruim onder het gemiddelde blijven, anders
    duurt het zoeken lang.
    """
    while True:
        cells = solved_cells(size)
        rng.shuffle(cells)
        if not is_solvable(cells, size):
            # Twee tegels (niet het gat) omwisselen maakt een onoplosbare
            # stand oplosbaar.
            a, b = [i for i in range(len(cells)) if cells[i]][:2]
            cells[a], cells[b] = cells[b], cells[a]
        if not is_solved(cells) and distance(cells, size) >= min_distance:
            return cells


def slide(cells, size, index):
    """Schuif de tegel op vakje ``index`` richting het gat.

    Geeft het aantal tegels dat verschoof, of ``0`` als het niet kan (het
    vakje is het gat zelf of ligt niet in dezelfde rij of kolom). ``cells``
    wordt alleen aangepast als de zet kan.
    """
    gap = cells.index(0)
    if index == gap:
        return 0
    if index // size == gap // size:
        step = 1 if index > gap else -1            # zelfde rij
    elif index % size == gap % size:
        step = size if index > gap else -size      # zelfde kolom
    else:
        return 0
    count = 0
    while gap != index:
        cells[gap] = cells[gap + step]
        gap += step
        count += 1
    cells[gap] = 0
    return count
