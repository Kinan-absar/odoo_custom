import io
import unittest
import zipfile

from openpyxl import Workbook
from PIL import Image

from ..wizard.import_reader import read_workbook, read_photos, net_of_vat, vat_percent


def sample_workbook(menu=None, ingredients=None, recipes=None, legacy=False):
    book = Workbook()
    book.remove(book.active)
    sheets = [
        ('1 Menu', 11, ['Meal or item name', 'Odoo sales price' if legacy else 'Selling price including VAT', 'Odoo product category',
                          'Image filename', 'Action', 'Internal reference', 'Odoo external ID', 'VAT rate'], menu or []),
        ('2 Ingredients', 18, ['Ingredient or item name', 'Buy or make?', 'Purchase quantity',
                                'Unit', 'Total price before VAT' if legacy else 'Total price including VAT', 'Supplier name', 'VAT rate'], ingredients or []),
        ('3 Recipes', 18, ['Meal or prepared item', 'Ingredient name', 'Quantity used',
                          'Unit', 'Amount made', 'Output unit'], recipes or []),
    ]
    for name, start, headers, rows in sheets:
        sheet = book.create_sheet(name)
        for col, h in enumerate(headers, 2):
            sheet.cell(7, col, h)
        sheet.cell(8, 2, 'Example — must never import')
        for r, values in enumerate(rows, start):
            for c, value in enumerate(values, 2):
                sheet.cell(r, c, value)
    stream = io.BytesIO()
    book.save(stream)
    return stream.getvalue()


class TestRestaurantImportReader(unittest.TestCase):
    def test_three_sheets_and_preparation_order(self):
        raw = sample_workbook(
            menu=[['Shawarma',17.25,None,None,'Update','S-1',None,15]],
            ingredients=[['Chicken','Buy',5,'kg',115,'Supplier',15],
                         ['Garlic Sauce','Make',None,'kg',None,None],
                         ['Garlic','Buy',1,'kg',13.8,'Supplier']],
            recipes=[['Shawarma','Chicken',150,'g',1,'pc'],
                     ['Shawarma','Garlic Sauce',30,'g',1,'pc'],
                     ['Garlic Sauce','Garlic',200,'g',1,'kg']])
        menu, ingredients, recipes, order, errors = read_workbook(raw)
        self.assertFalse(errors)
        self.assertEqual(len(menu), 1)
        self.assertEqual(menu['shawarma']['gross_price'], 17.25)
        self.assertEqual(menu['shawarma']['price'], 15)
        self.assertEqual(ingredients['chicken']['gross_cost'], 115)
        self.assertEqual(len(ingredients), 3)
        self.assertEqual(order, ['garlic sauce', 'shawarma'])
        self.assertEqual(ingredients['chicken']['cost'] / ingredients['chicken']['qty'], 20)
        self.assertEqual(recipes['shawarma'][0]['qty'], 150)

    def test_bad_quantities_and_missing_reference(self):
        raw = sample_workbook(menu=[['Meal',15,None,None,'Update',None,None]],
                              ingredients=[['Chicken','Buy',0,'kg',100,'Supplier']],
                              recipes=[['Meal','Chicken',150,'g',1,'pc']])
        errors = read_workbook(raw)[-1]
        self.assertTrue(any('positive' in e for e in errors))
        self.assertTrue(any('missing' in e for e in errors))

    def test_duplicate_and_skipped_output(self):
        raw = sample_workbook(menu=[['Meal',15,None,None,'Skip',None,None]],
                              ingredients=[['Chicken','Buy',5,'kg',100,'Supplier']],
                              recipes=[['Meal','Chicken',150,'g',1,'pc'],
                                       ['Meal','Chicken',100,'g',2,'pc']])
        errors = read_workbook(raw)[-1]
        self.assertTrue(any('skipped' in e for e in errors))
        self.assertTrue(any('duplicate component' in e for e in errors))
        self.assertTrue(any('identical' in e for e in errors))

    def test_cyclic_preparations(self):
        raw = sample_workbook(ingredients=[['A','Make',None,'kg',None,None],
                                           ['B','Make',None,'kg',None,None]],
                              recipes=[['A','B',1,'kg',1,'kg'],['B','A',1,'kg',1,'kg']])
        self.assertTrue(any('cycle' in e for e in read_workbook(raw)[-1]))

    def test_tax_zero_and_default_and_legacy_rejection(self):
        self.assertEqual(vat_percent(None), 15)
        self.assertEqual(vat_percent('0'), 0)
        self.assertEqual(net_of_vat(115,15), 100)
        self.assertEqual(net_of_vat(115,0), 115)
        self.assertAlmostEqual(net_of_vat(80,15), 69.5652173913)
        raw = sample_workbook(menu=[['Meal',17.25,None,None,'Update',None,None,None]],
                              ingredients=[['Chicken','Buy',5,'kg',100,'Supplier',0]])
        menu, ingredients, _, _, errors = read_workbook(raw)
        self.assertFalse(errors)
        self.assertEqual(menu['meal']['price'], 15)
        self.assertEqual(ingredients['chicken']['cost']/5,20)
        with self.assertRaisesRegex(ValueError, 'older net-price'):
            read_workbook(sample_workbook(legacy=True))

    def test_invalid_vat_and_make_rows(self):
        raw = sample_workbook(menu=[['Meal',17.25,None,None,'Update',None,None,0.15]],
                              ingredients=[['Garlic Sauce','Make',None,'kg',None,None,15]])
        errors = read_workbook(raw)[-1]
        self.assertTrue(any('VAT rate must be 15 or 0' in e for e in errors))
        self.assertTrue(any('VAT blank' in e for e in errors))

    def test_photo_only_ignores_unrelated_prices_and_recipes(self):
        raw = sample_workbook(menu=[['Meal', 'not a price', None, 'meal.jpg', 'Keep', 'M-1', None, 99]],
                              ingredients=[['Chicken','Buy',0,'kg',100,'Supplier']],
                              recipes=[['Meal','Missing Ingredient',150,'g',1,'pc']])
        menu, ingredients, recipes, order, errors = read_workbook(raw, menu_only=True)
        self.assertFalse(errors)
        self.assertEqual(menu['meal']['photo'], 'meal.jpg')
        self.assertEqual(menu['meal']['code'], 'M-1')
        self.assertIsNone(menu['meal']['price'])
        self.assertFalse(ingredients)
        self.assertFalse(recipes)
        self.assertFalse(order)
        self.assertTrue(read_workbook(raw)[-1])

    def test_photos_and_duplicates(self):
        img = io.BytesIO()
        Image.new('RGB',(8,8),'red').save(img, format='PNG')
        raw = io.BytesIO()
        with zipfile.ZipFile(raw, 'w') as archive:
            archive.writestr('photos/meal.png', img.getvalue())
        self.assertIn('meal.png', read_photos(raw.getvalue()))
        raw = io.BytesIO()
        with zipfile.ZipFile(raw, 'w') as archive:
            archive.writestr('photos/meal.png', img.getvalue())
            archive.writestr('other/MEAL.PNG', img.getvalue())
        with self.assertRaises(ValueError):
            read_photos(raw.getvalue())
