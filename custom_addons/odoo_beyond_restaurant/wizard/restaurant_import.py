import base64
import hashlib
import json
import zipfile

from odoo import _, Command, fields, models
from odoo.exceptions import AccessError, UserError
from odoo.tools.float_utils import float_round

from .import_reader import read_workbook, read_photos, norm


class RestaurantImport(models.TransientModel):
    _name = 'obr.restaurant.import'
    _description = 'Restaurant data import'

    company_id = fields.Many2one('res.company', required=True, default=lambda self: self.env.company,
                                 domain=lambda self: [('id', 'in', self.env.companies.ids)])
    workbook = fields.Binary(string='Restaurant workbook (.xlsx)', attachment=False)
    workbook_filename = fields.Char()
    photos = fields.Binary(string='Optional photos (.zip)', attachment=False)
    photos_filename = fields.Char()
    photos_only = fields.Boolean(string='Photos Only',
        help='Update only existing menu product images referenced in the workbook; ignore ingredient, recipe, price and category changes.')
    menu_category_id = fields.Many2one('product.category', string='Default category for new menu items')
    raw_category_id = fields.Many2one('product.category', string='Category for new purchased ingredients')
    prepared_category_id = fields.Many2one('product.category', string='Category for new prepared ingredients')
    configure_existing_ingredients = fields.Boolean(string='Apply Buy/Make routes to existing ingredients',
        help='Adds the selected route and enables Purchase for Buy ingredients. Conflicting inherited routes must be fixed manually.')
    update_ingredient_costs = fields.Boolean(string='Update existing purchased ingredient inventory costs',
        help='May revalue inventory. Leave off to preserve existing AVCO/standard costs; vendor prices are still imported.')
    replace_recipes = fields.Boolean(string='Replace differing existing restaurant recipes',
        help='The workbook must contain all components of each recipe. Existing non-restaurant or complex BoMs are never replaced.')
    state = fields.Selection([('draft', 'Upload'), ('invalid', 'Correct workbook'), ('ready', 'Validated'),
                              ('done', 'Imported')], default='draft', readonly=True)
    report = fields.Text(readonly=True)
    validation_token = fields.Char(readonly=True)
    validation_plan = fields.Char(readonly=True)
    # Use the current user's access rights for every object; no sudo.
    def _check_company(self):
        self.ensure_one()
        if not self.env.user.has_group('stock.group_stock_manager'):
            raise AccessError(_('Only an inventory manager may import restaurant data.'))
        if self.company_id not in self.env.companies:
            raise AccessError(_('Select one of your active companies.'))
        if self.company_id.currency_id.name != 'SAR':
            raise UserError(_('This workbook uses SAR; select a company whose currency is SAR.'))

    def _model(self, name):
        return self.env[name].with_context(allowed_company_ids=[self.company_id.id]).with_company(self.company_id)

    def _token(self):
        self.ensure_one()
        h = hashlib.sha256()
        for value in (self.workbook or b'', self.photos or b''):
            h.update(value if isinstance(value, bytes) else value.encode())
        h.update(json.dumps([self.company_id.id, self.menu_category_id.id, self.raw_category_id.id,
                             self.prepared_category_id.id, self.configure_existing_ingredients, self.update_ingredient_costs,
                             self.replace_recipes, self.photos_only]).encode())
        return h.hexdigest()

    def _dialog(self):
        return {'type': 'ir.actions.act_window', 'res_model': self._name, 'res_id': self.id,
                'view_mode': 'form', 'target': 'new', 'name': _('Import Restaurant Data')}

    def _find_product(self, row, menu=False):
        model = self._model('product.template').with_context(active_test=False)
        domain = [('company_id', 'in', [False, self.company_id.id])]
        ext = row.get('external')
        ref = row.get('code')
        record = model.browse()
        if ext:
            resolved = self.env.ref(ext, raise_if_not_found=False)
            if resolved:
                if resolved._name != 'product.template':
                    raise ValueError('External ID is not a product template.')
                record = model.browse(resolved.id).exists()
                if not record or (record.company_id and record.company_id.id != self.company_id.id):
                    raise ValueError('External ID belongs to another company.')
                if ref and record.default_code != ref:
                    raise ValueError('Internal reference does not match the external ID; do not change identifiers.')
        if not record and ref:
            record = model.search(domain + [('default_code', '=', ref)])
        if not record:
            name_matches = model.search(domain + [('name', 'ilike', row['name'])]).filtered(
                lambda p: norm(p.name) == norm(row['name']))
            if ref and name_matches:
                raise ValueError('Name matches an existing product with a different reference. Resolve the identifiers first.')
            if not ref:
                record = name_matches
        if len(record) > 1:
            raise ValueError('More than one product matches. Resolve duplicates in Odoo first.')
        if not record and (ext or row.get('action') == 'keep'):
            raise ValueError('Existing product not found. Check external ID / internal reference in this company.')
        if record and not record.active:
            raise ValueError('Matched product is archived; restore it manually if required.')
        if record and record.product_variant_count != 1 and not (menu and row.get('action') == 'keep'):
            raise ValueError('Multiple variants require individual configuration; not imported automatically.')
        return record

    def _uom(self, code):
        model = self._model('uom.uom')
        refs = {'kg': 'uom.product_uom_kgm', 'g': 'uom.product_uom_gram',
                'l': 'uom.product_uom_litre', 'ml': 'uom.product_uom_milliliter',
                'pc': 'uom.product_uom_unit'}
        record = self.env.ref(refs[code], raise_if_not_found=False)
        if record and record.active:
            return record
        aliases = {'kg': ['kg'], 'g': ['g'], 'l': ['L', 'Liter', 'Litre'],
                   'ml': ['mL', 'Milliliter', 'Millilitre'], 'pc': ['PC', 'Units', 'Unit(s)']}
        matches = model.search([('name', 'in', aliases[code])])
        if len(matches) != 1:
            raise ValueError(f'Cannot resolve a unique Odoo unit for {code}. Configure the unit first.')
        return matches

    def _stock_uom(self, code):
        # Store mass in kg, liquids in litres and pieces in the standard unit.
        return self._uom({'g':'kg', 'ml':'l'}.get(code, code))

    def _quantity(self, code, qty, target=None):
        # Grams/millilitres need not be installed as separate Odoo 18 units.
        # Convert explicitly to the standard kg/L before using Odoo UoM conversion.
        if code == 'pc' and target and norm(target.name) in ('pc', 'pcs', 'unit', 'units', 'unit(s)', 'piece', 'pieces'):
            return target, qty
        return self._stock_uom(code), qty / 1000.0 if code in ('g', 'ml') else qty

    def _category(self, name):
        categories = self._model('product.category').search([])
        matches = categories.filtered(lambda c: norm(c.complete_name) == norm(name))
        if not matches and '/' not in name:
            matches = categories.filtered(lambda c: norm(c.name) == norm(name))
        if len(matches) != 1:
            raise ValueError(f'Product category not found or ambiguous: {name}. Use an existing Odoo category/path.')
        return matches

    def _route(self, mode):
        xmlid = 'purchase_stock.route_warehouse0_buy' if mode == 'buy' else 'mrp.route_warehouse0_manufacture'
        route = self.env.ref(xmlid, raise_if_not_found=False)
        if route and route.active and (not route.company_id or route.company_id == self.company_id):
            return route
        routes = self._model('stock.route').search([
            ('company_id', 'in', [False, self.company_id.id]),
            ('product_selectable', '=', True), ('rule_ids.action', '=', 'buy' if mode == 'buy' else 'manufacture')])
        if len(routes) != 1:
            raise ValueError(f'Cannot uniquely locate the {mode} route. Configure it in Inventory first.')
        return routes

    def _supplier(self, name):
        model = self._model('res.partner').with_context(active_test=False)
        matches = model.search([('company_id', 'in', [False, self.company_id.id]),
                                ('name', '=ilike', name), ('parent_id', '=', False)]).filtered(
                                    lambda p: norm(p.name) == norm(name))
        if len(matches) > 1 or (matches and not matches.active):
            raise ValueError(f'Supplier is ambiguous or archived: {name}.')
        return matches

    def _bom(self, product, typ):
        model = self._model('mrp.bom')
        if not product:
            return model.browse()
        if product.product_variant_count != 1:
            raise ValueError('A recipe needs one specific product variant; configure this product manually.')
        matches = model.search([('product_tmpl_id', '=', product.id),
                                ('company_id', 'in', [False, self.company_id.id]),
                                ('product_id', 'in', [False, product.product_variant_id.id])])
        if len(matches) > 1:
            raise ValueError('Multiple active BoMs exist; resolve them manually.')
        if matches and (matches.company_id != self.company_id or matches.type != typ):
            raise ValueError('Existing global BoM or different BoM type; resolve it manually.')
        return matches

    def _same_recipe(self, bom, output_uom, yield_qty, lines, products):
        if not bom or len(bom.bom_line_ids) != len(lines):
            return False
        if bom.product_uom_id.category_id != output_uom.category_id:
            return False
        if abs(bom.product_uom_id._compute_quantity(bom.product_qty, output_uom, round=False) - yield_qty) > 1e-7:
            return False
        for line in lines:
            pr = products[line['ingredient']]['record']
            if not pr:
                return False
            existing = bom.bom_line_ids.filtered(lambda l: l.product_id == pr.product_variant_id)
            if len(existing) != 1 or existing.product_uom_id.category_id != line['uom'].category_id:
                return False
            if abs(existing.product_uom_id._compute_quantity(existing.product_qty, line['uom'], round=False) - line['qty']) > 1e-7:
                return False
        return True

    def _price_taxes(self, product, sale):
        # The import writes NET prices. Tax records are never modified here.
        if product:
            taxes = product.taxes_id if sale else product.supplier_taxes_id
        else:
            company = self.company_id
            taxes = company.account_sale_tax_id if sale else company.account_purchase_tax_id
        return taxes.filtered(lambda tax: tax.company_id == self.company_id and tax.active)

    def _check_price_tax(self, product, sale, rate):
        taxes = self._price_taxes(product, sale)
        # Complex or included taxes make a net-price import ambiguous.
        # Do not silently apply a second VAT deduction or change tax settings.
        if any(t.amount_type != 'percent' or (t.amount != 0 and t.price_include)
               for t in taxes):
            kind = 'Sales' if sale else 'Purchase'
            raise ValueError(f'{kind} taxes must be simple tax-excluded percentages. Review tax configuration in Odoo.')
        nonzero = taxes.filtered(lambda t: t.amount != 0)
        if len(nonzero) > 1:
            raise ValueError('Multiple nonzero taxes on this product; review the tax configuration manually.')
        configured = sum(taxes.mapped('amount'))
        if abs(configured - rate) > 0.00001:
            if sale:
                raise ValueError(f'Workbook VAT {rate:g}% differs from Odoo Sales Taxes {configured:g}%. Correct the workbook or Odoo taxes before importing.')
            # Actual supplier VAT can legitimately differ from the product default.
            return f'Workbook purchase VAT {rate:g}% differs from Odoo default purchase tax {configured:g}%. Check the actual supplier tax/fiscal position before ordering.'
        return None

    def _sale_price(self, value):
        # Respect Product Price precision without changing global accounting settings.
        digits = self.env['decimal.precision'].precision_get('Product Price')
        return float_round(value, precision_digits=digits)

    def _photo_value(self, row, photos, product):
        # The template image is shared across companies when no company is
        # assigned. Never alter a shared product from this company-specific wizard.
        if not product or product.company_id != self.company_id:
            raise ValueError('Photos can only be updated on existing products belonging to the selected company.')
        filename = norm(row['photo'])
        if filename not in photos:
            raise ValueError(f"Photo {row['photo']} is missing from the ZIP.")
        return photos[filename]

    def _prepare_photos_only(self, menu, photos, errors):
        products, visited = {}, set()
        skipped = 0
        if not photos:
            errors.append('Photos Only requires a non-empty photo ZIP.')
        for key, row in menu.items():
            if row['action'] == 'skip' or not row['photo']:
                skipped += 1
                continue
            try:
                if not row['external'] and not row['code']:
                    raise ValueError('An external ID or internal reference is required for a photo-only import.')
                # Keep semantics force a match to an existing product.
                product = self._find_product(dict(row, action='keep'), menu=True)
                if product.id in visited:
                    raise ValueError('The same Odoo product has more than one photo row.')
                photo = self._photo_value(row, photos, product)
                visited.add(product.id)
                products[key] = dict(row=row, record=product, vals={'image_1920': photo},
                                     uom=product.uom_id, menu=True)
            except (ValueError, UserError) as exc:
                errors.append(f"{row['pos']}: {exc}")
        if not products:
            errors.append('No existing menu product photos were matched.')
        preview = ['PHOTOS ONLY — No prices, inventory, supplier prices or recipes will be changed.',
                   f'Photos to update: {len(products)}', f'Menu rows skipped: {skipped}', '', 'PHOTO PLAN']
        preview += [f"UPDATE IMAGE | {p['row']['name']} | {p['row']['photo']}" for p in products.values()]
        return dict(products=products, suppliers={}, boms={}, order=[]), errors, preview

    def _prepare(self):
        self._check_company()
        try:
            menu, ingredients, recipes, order, errors = read_workbook(base64.b64decode(self.workbook or b'', validate=True), menu_only=self.photos_only)
            photos = read_photos(base64.b64decode(self.photos, validate=True)) if self.photos else {}
        except Exception as exc:
            # Wrong/malformed input is reported before any record can be touched.
            return None, [str(exc)], []
        if self.photos_only:
            return self._prepare_photos_only(menu, photos, errors)
        warnings, products, used_ids, used_refs, supplier_records, bom_plans = [], {}, {}, {}, {}, {}
        counts = {'menu new': 0, 'menu update': 0, 'menu kept': 0, 'menu skipped': 0,
                  'ingredients new': 0, 'ingredients existing': 0, 'recipes new': 0,
                  'recipes replace': 0, 'recipes unchanged': 0}
        for key, row in list(menu.items()) + list(ingredients.items()):
            is_menu = key in menu
            if is_menu and row['action'] == 'skip':
                counts['menu skipped'] += 1
                continue
            try:
                product = self._find_product(row, menu=is_menu)
                if product:
                    if product.id in used_ids:
                        raise ValueError(f"Same Odoo product already matched to {used_ids[product.id]}.")
                    used_ids[product.id] = row['name']
                if row.get('code'):
                    if row['code'] in used_refs:
                        raise ValueError('Duplicate internal reference in the workbook.')
                    used_refs[row['code']] = key
                vals = {}
                if is_menu:
                    update = row['action'] == 'update'
                    if not product or update:
                        if product and not product.company_id:
                            raise ValueError('Shared products cannot be changed by this company-specific import.')
                        if product and product.type != 'consu':
                            raise ValueError('Existing menu product is not Goods; review manually.')
                        if product and norm(product.name) != key:
                            others = self._model('product.template').with_context(active_test=False).search([
                                ('id', '!=', product.id), ('company_id', 'in', [False, self.company_id.id]),
                                ('name', 'ilike', row['name'])]).filtered(lambda p: norm(p.name) == key)
                            if others:
                                raise ValueError('Corrected name conflicts with another existing Odoo product.')
                        self._check_price_tax(product, True, row['vat_rate'])
                        net_price = self._sale_price(row['price'])
                        vals.update(name=row['name'], list_price=net_price, available_in_pos=True, sale_ok=True)
                        reformed_gross = self.company_id.currency_id.round(net_price * (1 + row['vat_rate'] / 100))
                        if abs(reformed_gross - row['gross_price']) >= .009:
                            warnings.append(f"{row['pos']}: Odoo Product Price precision may produce {reformed_gross:.2f} SAR incl. VAT instead of {row['gross_price']:.2f}; verify POS price.")
                        if row['category']:
                            vals['categ_id'] = self._category(row['category']).id
                        elif not product:
                            if not self.menu_category_id:
                                raise ValueError('Choose the default menu product category.')
                            vals['categ_id'] = self.menu_category_id.id
                        if row['photo']:
                            if norm(row['photo']) not in photos:
                                raise ValueError(f"Photo {row['photo']} is missing from the ZIP.")
                            vals['image_1920'] = photos[norm(row['photo'])]
                        if not product:
                            # Product category is not the same as POS category. If the
                            # existing POS has a uniquely matching leaf, assign it.
                            if row['category']:
                                leaf = row['category'].split('/')[-1].strip()
                                pos_categories = self._model('pos.category').search([('name', 'ilike', leaf)]).filtered(lambda c: norm(c.name) == norm(leaf))
                                if len(pos_categories) == 1:
                                    vals['pos_categ_ids'] = [Command.link(pos_categories.id)]
                                else:
                                    warnings.append(f"{row['pos']}: no unique POS category matches {leaf}; assign it in POS configuration.")
                            vals.update(type='consu', is_storable=False, purchase_ok=False,
                                        uom_id=self._uom('pc').id, uom_po_id=self._uom('pc').id)
                            if row['code']:
                                vals['default_code'] = row['code']
                    else:
                        if row['photo']:
                            if photos:
                                vals['image_1920'] = self._photo_value(row, photos, product)
                            else:
                                warnings.append(f"{row['pos']}: No photo ZIP uploaded; existing image kept.")
                        if product and (norm(product.name) != key or
                                (isinstance(row['price'], (int, float)) and abs(product.list_price - self._sale_price(row['price'])) > .00001)):
                            warnings.append(f"{row['pos']}: Keep selected; non-photo product edits will be ignored.")
                    uom = product.uom_id if product else self._uom('pc')
                    counts['menu kept' if product and not update else 'menu update' if product else 'menu new'] += 1
                else:
                    buy = row['mode'] == 'buy'
                    uom = product.uom_id if product else self._stock_uom(row['unit'])
                    uom_input, input_qty = self._quantity(row['unit'], row['qty'] or 1.0, uom)
                    if uom.category_id != uom_input.category_id:
                        raise ValueError('Workbook unit does not match the existing inventory unit category.')
                    if product and (product.type != 'consu' or not product.is_storable):
                        raise ValueError('Existing ingredient is not inventory-tracked Goods. Correct it in Odoo first.')
                    if not product:
                        category = self.raw_category_id if buy else self.prepared_category_id
                        if not category:
                            raise ValueError('Choose the category for new purchased/prepared ingredients.')
                        inherited = getattr(category, 'total_route_ids', category.route_ids)
                        if any(rule.action == ('manufacture' if buy else 'buy') for rule in inherited.rule_ids):
                            raise ValueError('The selected category supplies a conflicting Buy/Manufacture route.')
                        vals.update(name=row['name'], type='consu', is_storable=True, sale_ok=False,
                                    available_in_pos=False, purchase_ok=buy, categ_id=category.id,
                                    uom_id=uom.id, uom_po_id=uom.id,
                                    route_ids=[Command.link(self._route(row['mode']).id)])
                    else:
                        desired_route = self._route(row['mode'])
                        inherited = getattr(product.categ_id, 'total_route_ids', product.categ_id.route_ids)
                        if self.configure_existing_ingredients:
                            if not product.company_id:
                                raise ValueError('Cannot change routes on a shared product.')
                            # Preserve unrelated routes, but never leave competing Buy and Manufacture routes.
                            opposite_action = 'manufacture' if buy else 'buy'
                            if any(rule.action == opposite_action for rule in inherited.rule_ids):
                                raise ValueError('The category supplies a conflicting Buy/Manufacture route. Fix the category before import.')
                            opposite = product.route_ids.filtered(lambda r: any(rule.action == opposite_action for rule in r.rule_ids))
                            vals['route_ids'] = [Command.unlink(r.id) for r in opposite] + [Command.link(desired_route.id)]
                            vals['purchase_ok'] = buy
                        else:
                            if desired_route not in (product.route_ids | inherited):
                                warnings.append(f"{row['pos']}: existing product lacks the {row['mode']} route; review its routes before replenishment.")
                            if buy and not product.purchase_ok:
                                warnings.append(f"{row['pos']}: existing ingredient is not marked Purchase; enable it before reordering.")
                    if buy:
                        tax_warning = self._check_price_tax(product, False, row['vat_rate'])
                        if tax_warning:
                            warnings.append(f"{row['pos']}: {tax_warning}")
                        cost = row['cost'] / uom_input._compute_quantity(input_qty, uom, round=False)
                        if product and product.uom_po_id.category_id != uom.category_id:
                            raise ValueError('Existing purchase unit does not match inventory unit.')
                        if not product or self.update_ingredient_costs:
                            if product and not product.company_id:
                                raise ValueError('Shared product inventory cost cannot be changed by this import.')
                            vals['standard_price'] = cost
                        supplier_key = norm(row['supplier'])
                        if supplier_key not in supplier_records:
                            supplier_records[supplier_key] = self._supplier(row['supplier'])
                        if product:
                            vendor = supplier_records[supplier_key]
                            if vendor:
                                vendor_lines = self._model('product.supplierinfo').search([
                                    ('product_tmpl_id', '=', product.id), ('partner_id', '=', vendor.id),
                                    ('company_id', '=', self.company_id.id), ('product_id', '=', False),
                                    ('min_qty', '=', 0), ('date_start', '=', False), ('date_end', '=', False),
                                    ('currency_id', '=', self.company_id.currency_id.id)])
                                if len(vendor_lines) > 1:
                                    raise ValueError('Multiple matching vendor price lines; resolve them first.')
                    counts['ingredients existing' if product else 'ingredients new'] += 1
                products[key] = dict(row=row, record=product, vals=vals, uom=uom, menu=is_menu)
            except (ValueError, UserError) as exc:
                errors.append(f"{row['pos']}: {exc}")
        for key in order:
            lines = recipes[key]
            if key not in products or any(l['ingredient'] not in products for l in lines):
                continue
            item = products[key]
            try:
                typ = 'phantom' if item['menu'] else 'normal'
                output, yield_qty = self._quantity(lines[0]['yield_unit'], lines[0]['yield_qty'], item['uom'])
                if output.category_id != item['uom'].category_id:
                    raise ValueError('Recipe output unit does not match the product unit.')
                for line in lines:
                    line['uom'], line['qty'] = self._quantity(line['unit'], line['qty'], products[line['ingredient']]['uom'])
                    if line['uom'].category_id != products[line['ingredient']]['uom'].category_id:
                        raise ValueError(f"Ingredient unit mismatch on {line['pos']}.")
                bom = self._bom(item['record'], typ)
                same = self._same_recipe(bom, output, yield_qty, lines, products)
                if bom and not bom.restaurant_recipe:
                    raise ValueError('Existing BoM is not marked Restaurant Recipe; review and mark it manually.')
                if bom and not same:
                    if not self.replace_recipes:
                        raise ValueError('Recipe differs from existing BoM. Enable Replace differing existing restaurant recipes after review.')
                    if bom.operation_ids or bom.byproduct_ids or any(l.operation_id or l.bom_product_template_attribute_value_ids for l in bom.bom_line_ids):
                        raise ValueError('Existing BoM has operations, by-products or variant rules; edit it manually.')
                action = 'unchanged' if same else 'replace' if bom else 'new'
                counts['recipes ' + action] += 1
                bom_plans[key] = dict(bom=bom, typ=typ, output=output, yield_qty=yield_qty, lines=lines, action=action)
            except (ValueError, UserError) as exc:
                errors.append(f"{lines[0]['pos']}: {exc}")
        quote_costs = {}
        for key, item in products.items():
            if not item['menu'] and item['row']['mode'] == 'buy':
                row = item['row']
                base_uom, qty = self._quantity(row['unit'], row['qty'], item['uom'])
                quote_costs[key] = row['cost'] / base_uom._compute_quantity(qty, item['uom'], round=False)
        for key in order:
            p = bom_plans.get(key)
            if p and all(l['ingredient'] in quote_costs for l in p['lines']):
                total = sum(l['uom']._compute_quantity(l['qty'], products[l['ingredient']]['uom'], round=False) *
                            quote_costs[l['ingredient']] for l in p['lines'])
                yield_in_stock_units = p['output']._compute_quantity(p['yield_qty'], products[key]['uom'], round=False)
                quote_costs[key] = total / yield_in_stock_units
        no_recipe = [row['name'] for key, row in menu.items() if row['action'] != 'skip' and key not in recipes]
        if no_recipe:
            warnings.append(f'{len(no_recipe)} menu items have no recipe in this file. No existing recipe will be removed; those without a BoM need recipes before automatic ingredient consumption works.')
        if not products:
            errors.append('No included products or ingredients to import.')
        preview = [f'{key.capitalize()}: {value}' for key, value in counts.items()]
        preview += ['','PRODUCT PLAN'] + [f"{'UPDATE' if p['record'] else 'CREATE'} | {p['row']['name']}" for p in products.values() if p['vals'] or not p['menu']]
        preview += ['', 'PHOTO PLAN'] + [f"UPDATE IMAGE | {p['row']['name']} | {p['row']['photo']}" for p in products.values() if 'image_1920' in p['vals']]
        preview += ['','RECIPE PLAN'] + [f"{p['action'].upper()} | {products[key]['row']['name']} | {len(p['lines'])} components" for key,p in bom_plans.items()]
        preview += ['', 'MENU PRICE PLAN (gross → Odoo net; SAR)'] + [
            f"{p['row']['name']} | {p['row']['gross_price']:.2f} incl. VAT ({p['row']['vat_rate']:g}%) → {p['vals']['list_price']:.4f} excl. VAT"
            for p in products.values() if p['menu'] and 'list_price' in p['vals']]
        preview += ['', 'SUPPLIER PRICE PLAN (gross → net; SAR)'] + [
            f"{p['row']['name']} | {p['row']['supplier']} | {p['row']['gross_cost']:.2f} incl. VAT ({p['row']['vat_rate']:g}%) → {p['row']['cost']:.4f} excl. VAT / {p['row']['qty']:g} {p['row']['unit']}"
            for p in products.values() if not p['menu'] and p['row']['mode'] == 'buy']
        preview += ['', 'QUOTE-BASED UNIT COST ESTIMATES (SAR EXCL. VAT; existing inventory valuation may differ)'] + [
            f"{products[k]['row']['name']} | {v:.4f} SAR / {products[k]['uom'].name}" for k, v in quote_costs.items()]
        return dict(products=products, suppliers=supplier_records, boms=bom_plans, order=order), errors, preview + (['','WARNINGS'] + warnings if warnings else [])

    def action_download_template(self):
        self.ensure_one()
        self._check_company()
        return {'type': 'ir.actions.act_url', 'url': '/odoo_beyond_restaurant/static/description/restaurant_import_template.xlsx',
                'target': 'self'}

    def _plan_signature(self, plan):
        products = [(k, p['record'].id, str(p['record'].write_date) if p['record'] else '',
                     p['uom'].id, p['vals'].get('categ_id'), bool(p['vals'])) for k,p in plan['products'].items()]
        boms = [(k, p['bom'].id, str(p['bom'].write_date) if p['bom'] else '', p['action']) for k,p in plan['boms'].items()]
        suppliers = [(k, partner.id) for k,partner in plan['suppliers'].items()]
        return hashlib.sha256(json.dumps([products, boms, suppliers]).encode()).hexdigest()

    def action_validate(self):
        self.ensure_one()
        plan, errors, preview = self._prepare()
        self.write({'state': 'invalid' if errors else 'ready',
                    'validation_token': False if errors else self._token(),
                    'validation_plan': False if errors else self._plan_signature(plan),
                    'report': '\n'.join((['ERRORS — nothing imported'] + errors + [''] if errors else ['VALIDATED — no data has been changed', '']) + preview)})
        return self._dialog()

    def action_import(self):
        self.ensure_one()
        self._check_company()
        if self.state != 'ready' or self.validation_token != self._token():
            raise UserError(_('Validate the workbook and all options again before importing.'))
        plan, errors, preview = self._prepare()
        if errors:
            self.write({'state':'invalid', 'validation_token':False, 'report':'\n'.join(errors + preview)})
            return self._dialog()
        if self.validation_plan != self._plan_signature(plan):
            self.write({'state':'invalid', 'validation_token':False, 'validation_plan':False,
                        'report':'Database records changed since validation. Click Validate Workbook again.'})
            return self._dialog()
        # One Odoo transaction: any error rolls back all real changes.
        product_model = self._model('product.template')
        for item in plan['products'].values():
            vals = dict(item['vals'])
            if item['record']:
                if vals:
                    item['record'].write(vals)
            else:
                vals['company_id'] = self.company_id.id
                item['record'] = product_model.create(vals)
        for item in plan['products'].values():
            row, product = item['row'], item['record']
            try:
                if item['menu'] and 'list_price' in item['vals']:
                    self._check_price_tax(product, True, row['vat_rate'])
                elif not item['menu'] and row['mode'] == 'buy':
                    self._check_price_tax(product, False, row['vat_rate'])
            except ValueError as exc:
                raise UserError(f"{row['name']}: {exc}") from exc
            if item['menu'] or row['mode'] != 'buy':
                continue
            key = norm(row['supplier'])
            partner = plan['suppliers'][key]
            if not partner:
                partner = self._model('res.partner').create({
                    'name':row['supplier'], 'company_id':self.company_id.id, 'supplier_rank':1})
                plan['suppliers'][key] = partner
            # Supplier prices use the product purchase UoM, not the batch price.
            purchase_uom = product.uom_po_id
            input_uom, input_qty = self._quantity(row['unit'], row['qty'], purchase_uom)
            purchase_qty = input_uom._compute_quantity(input_qty, purchase_uom, round=False)
            info = self._model('product.supplierinfo')
            lines = info.search([('product_tmpl_id', '=', product.id), ('partner_id', '=', partner.id),
                                 ('company_id', '=', self.company_id.id), ('product_id', '=', False),
                                 ('min_qty', '=', 0), ('date_start', '=', False), ('date_end', '=', False),
                                 ('currency_id', '=', self.company_id.currency_id.id)])
            vals = {'price':row['cost']/purchase_qty}
            if len(lines) > 1:
                raise UserError(_('Multiple matching supplier price records; import rolled back.'))
            if lines:
                lines.write(vals)
            else:
                vals.update(product_tmpl_id=product.id, partner_id=partner.id, company_id=self.company_id.id,
                            currency_id=self.company_id.currency_id.id, min_qty=0)
                info.create(vals)
        for key in plan['order']:
            p = plan['boms'].get(key)
            if not p or p['action'] == 'unchanged':
                continue
            item = plan['products'][key]
            lines = [Command.create({'product_id':plan['products'][line['ingredient']]['record'].product_variant_id.id,
                                     'product_qty':line['qty'], 'product_uom_id':line['uom'].id}) for line in p['lines']]
            vals = {'product_qty':p['yield_qty'], 'product_uom_id':p['output'].id,
                    'bom_line_ids':([Command.clear()] if p['bom'] else []) + lines}
            if p['bom']:
                p['bom'].write(vals)
            else:
                vals.update(product_tmpl_id=item['record'].id, company_id=self.company_id.id,
                            type=p['typ'], restaurant_recipe=True)
                self._model('mrp.bom').create(vals)
            # Seed cost only for a newly created prepared item. Existing AVCO is preserved.
            if not item['menu'] and p['action'] == 'new' and 'name' in item['vals']:
                cost = sum(line['uom']._compute_quantity(line['qty'], plan['products'][line['ingredient']]['record'].uom_id,
                           round=False) * plan['products'][line['ingredient']]['record'].standard_price for line in p['lines'])
                quantity = p['output']._compute_quantity(p['yield_qty'], item['record'].uom_id, round=False)
                item['record'].standard_price = cost / quantity
        self.write({'state':'done', 'validation_token':False,
                    'report':'\n'.join(['IMPORTED SUCCESSFULLY', 'No opening stock, reorder levels or accounting settings were changed.', ''] + preview)})
        return self._dialog()
