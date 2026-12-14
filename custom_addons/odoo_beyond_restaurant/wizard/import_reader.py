"""Read the restaurant collection workbook without any database writes."""
import base64
import io
import math
import os
import unicodedata
import zipfile
from collections import defaultdict
from decimal import Decimal

from openpyxl import load_workbook
from PIL import Image, UnidentifiedImageError

MAX_FILE = 30 * 1024 * 1024
MAX_EXPANDED = 100 * 1024 * 1024
MAX_ROWS = 10000


def norm(value):
    return ' '.join(unicodedata.normalize('NFKC', str(value or '')).split()).casefold()


def label(value):
    return str(value if value is not None else '').strip()


def number(value, field, positive=False):
    if isinstance(value, bool) or value is None or value == '':
        raise ValueError(f'{field} is required and must be a number.')
    try:
        result = float(value)
    except (ValueError, TypeError):
        raise ValueError(f'{field} must be a number.') from None
    if not math.isfinite(result) or result < 0 or (positive and result == 0):
        raise ValueError(f'{field} must be {"positive" if positive else "non-negative"}.')
    return result


def vat_percent(value):
    """Workbook rates are plain numbers (15 or 0), not Excel fractions."""
    if value is None or value == '':
        return 15.0
    rate = number(value, 'VAT rate (enter 15 or 0)')
    if rate not in (0.0, 15.0):
        raise ValueError('VAT rate must be 15 or 0; leave blank for 15.')
    return rate


def net_of_vat(gross, rate):
    # Keep batch net amounts unrounded here: unit conversion divides the exact
    # batch amount. Odoo later applies the product price/currency precision.
    return float(Decimal(str(gross)) / (Decimal(1) + Decimal(str(rate)) / Decimal(100)))


def unit(value):
    key = norm(label(value).split('/')[0])
    if key not in ('kg', 'g', 'l', 'ml', 'pc'):
        raise ValueError('Use kg, g, L, mL or pc from the unit list.')
    return key


def safe_zip(raw):
    if not raw or len(raw) > MAX_FILE:
        raise ValueError('The file is empty or exceeds 30 MB.')
    archive = zipfile.ZipFile(io.BytesIO(raw))
    if len(archive.infolist()) > 5000 or sum(i.file_size for i in archive.infolist()) > MAX_EXPANDED:
        archive.close()
        raise ValueError('The compressed file contains too much data (100 MB limit).')
    return archive


def read_photos(raw):
    if not raw:
        return {}
    photos = {}
    with safe_zip(raw) as archive:
        for info in archive.infolist():
            if info.is_dir() or info.filename.startswith('__MACOSX/') or os.path.basename(info.filename).startswith('.'):
                continue
            name = os.path.basename(info.filename.replace('\\', '/'))
            if not name.lower().endswith(('.jpg', '.jpeg', '.png', '.webp')):
                continue
            key = norm(name)
            if key in photos:
                raise ValueError(f'Duplicate photo filename: {name}.')
            if info.file_size > 10 * 1024 * 1024:
                raise ValueError(f'{name}: image exceeds 10 MB.')
            raw_photo = archive.read(info)
            try:
                with Image.open(io.BytesIO(raw_photo)) as img:
                    if img.format not in ('JPEG', 'PNG', 'WEBP') or img.width * img.height > 20_000_000:
                        raise ValueError(f'{name}: unsupported image or exceeds 20 megapixels.')
                    img.verify()
            except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
                raise ValueError(f'{name}: invalid image.') from exc
            photos[key] = base64.b64encode(raw_photo)
    return photos


def read_workbook(raw, menu_only=False):
    # Check ZIP size before openpyxl parses the XML.
    with safe_zip(raw):
        pass
    book = load_workbook(io.BytesIO(raw), read_only=True, data_only=False, keep_links=False)
    errors, menu, ingredients, recipes = [], {}, {}, defaultdict(list)
    try:
        expected = {'1 Menu': (11, 9, ['Meal or item name', 'Selling price including VAT', 'Odoo product category', 'Image filename', 'Action', 'Internal reference', 'Odoo external ID', 'VAT rate']),
                    '2 Ingredients': (18, 8, ['Ingredient or item name', 'Buy or make?', 'Purchase quantity', 'Unit', 'Total price including VAT', 'Supplier name', 'VAT rate']),
                    '3 Recipes': (18, 7, ['Meal or prepared item', 'Ingredient name', 'Quantity used', 'Unit', 'Amount made', 'Output unit'])}
        for tab, (start, width, headers) in expected.items():
            if menu_only and tab != '1 Menu':
                continue
            if tab not in book.sheetnames:
                raise ValueError(f'Missing worksheet: {tab}. Download/use the updated restaurant workbook.')
            sheet = book[tab]
            if (sheet.max_row or 0) > MAX_ROWS:
                raise ValueError(f'{tab}: maximum {MAX_ROWS} rows.')
            actual = next(sheet.iter_rows(min_row=7, max_row=7, min_col=2, max_col=width, values_only=True))
            if not all(label(cell).startswith(h) for cell, h in zip(actual, headers)):
                raise ValueError(f'{tab}: unexpected column headers. Use the new VAT-inclusive workbook; older net-price workbooks are not accepted.')
            for row_no, row in enumerate(sheet.iter_rows(min_row=start, min_col=2, max_col=width, values_only=False), start):
                vals = [c.value for c in row]
                if not any(v is not None and v != '' for v in vals):
                    continue
                pos = f'{tab} row {row_no}'
                try:
                    if any(c.data_type == 'f' for c in row):
                        raise ValueError('Use values, not formulas.')
                    name = label(vals[0])
                    if not name or len(name) > 255:
                        raise ValueError('A name (up to 255 characters) is required.')
                    key = norm(name)
                    if tab == '1 Menu':
                        action = norm(vals[4]) or 'update'
                        if action not in ('keep', 'update', 'skip'):
                            raise ValueError('Action must be Keep, Update or Skip.')
                        if key in menu:
                            raise ValueError(f'Duplicate menu name: {name}.')
                        rate = vat_percent(vals[7]) if not menu_only and action != 'skip' else None
                        gross = (number(vals[1], 'Selling price including VAT') if not menu_only and
                                 (action == 'update' or (action == 'keep' and vals[1] not in (None, ''))) else None)
                        menu[key] = dict(name=name, price=net_of_vat(gross, rate) if gross is not None else None,
                                         gross_price=gross, vat_rate=rate,
                                         category=label(vals[2]), photo=label(vals[3]), action=action,
                                         code=label(vals[5]), external=label(vals[6]), pos=pos)
                    elif tab == '2 Ingredients':
                        if key in ingredients or key in menu:
                            raise ValueError(f'Duplicate product name: {name}. Use distinct names for sale items and ingredients.')
                        mode = norm(label(vals[1]).split('/')[0])
                        if mode not in ('buy', 'make'):
                            raise ValueError('Choose Buy / شراء or Make / تحضير.')
                        qty = number(vals[2], 'Purchase quantity', True) if mode == 'buy' else None
                        rate = vat_percent(vals[6]) if mode == 'buy' else None
                        gross = number(vals[4], 'Total price including VAT') if mode == 'buy' else None
                        cost = net_of_vat(gross, rate) if mode == 'buy' else None
                        supplier = label(vals[5])
                        if mode == 'buy' and not supplier:
                            raise ValueError('Supplier name is required for purchased ingredients.')
                        if mode == 'make' and any(v not in (None, '') for v in (vals[2], vals[4], vals[5], vals[6])):
                            raise ValueError('For Make, leave purchase quantity, cost, supplier and VAT blank.')
                        ingredients[key] = dict(name=name, mode=mode, qty=qty, cost=cost, gross_cost=gross, vat_rate=rate,
                                                unit=unit(vals[3]), supplier=supplier, pos=pos)
                    else:
                        ingredient = norm(vals[1])
                        if not ingredient:
                            raise ValueError('Ingredient name is required.')
                        recipes[key].append(dict(ingredient=ingredient, qty=number(vals[2], 'Quantity used', True),
                                                 unit=unit(vals[3]), yield_qty=number(vals[4], 'Amount made', True),
                                                 yield_unit=unit(vals[5]), pos=pos, name=name))
                except ValueError as exc:
                    errors.append(f'{pos}: {exc}')
    finally:
        book.close()
    # Validate references, consistent output, duplicates and dependency cycles.
    known = set(ingredients) | {key for key, row in menu.items() if row['action'] != 'skip'}
    for key, lines in recipes.items():
        first = lines[0]
        if key not in known:
            errors.append(f"{first['pos']}: meal/prepared item is missing or skipped: {first['name']}.")
        elif key in ingredients and ingredients[key]['mode'] != 'make':
            errors.append(f"{first['pos']}: only Make ingredients can have a preparation recipe.")
        seen = set()
        for line in lines:
            ing = line['ingredient']
            if ing not in ingredients:
                errors.append(f"{line['pos']}: ingredient is missing from 2 Ingredients: {ing}.")
            if ing in seen:
                errors.append(f"{line['pos']}: duplicate component; combine its quantities in one row.")
            seen.add(ing)
            if (line['yield_qty'], line['yield_unit']) != (first['yield_qty'], first['yield_unit']):
                errors.append(f"{line['pos']}: recipe output quantity and unit must be identical on every line.")
    for key, row in ingredients.items():
        if row['mode'] == 'make' and key not in recipes:
            errors.append(f"{row['pos']}: Make ingredient requires its own recipe in 3 Recipes.")
    order, states = [], {}
    def visit(key):
        if states.get(key) == 1:
            errors.append(f"Recipe cycle involving {recipes[key][0]['name']}.")
            return
        if states.get(key) == 2:
            return
        states[key] = 1
        for line in recipes[key]:
            if line['ingredient'] in recipes:
                visit(line['ingredient'])
        states[key] = 2
        order.append(key)
    for key in recipes:
        visit(key)
    return menu, ingredients, dict(recipes), order, errors
