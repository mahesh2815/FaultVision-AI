import unittest

from backend.main import parse_csv


class CsvParserTests(unittest.TestCase):
    def test_optional_columns_can_be_absent(self):
        rows = parse_csv("temperature,vibration,current\n60,2,4\n61,3,5\n")
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[0].pressure, 0)
        self.assertEqual(rows[0].rpm, 0)

    def test_blank_cells_are_median_imputed(self):
        rows = parse_csv("temperature,vibration,current\n60,2,4\n,NA,5\n70,4,6\n")
        self.assertEqual(rows[1].temperature, 65)
        self.assertEqual(rows[1].vibration, 3)
        self.assertEqual(rows[1].current, 5)

    def test_aliases_and_semicolon_delimiter(self):
        rows = parse_csv("Temp (C);Vibration RMS;Current A\n50;1.2;4\n")
        self.assertEqual(rows[0].temperature, 50)
        self.assertEqual(rows[0].vibration, 1.2)
        self.assertEqual(rows[0].current, 4)

    def test_missing_required_column_is_explained(self):
        with self.assertRaisesRegex(ValueError, "Missing required sensor columns"):
            parse_csv("temperature,current\n50,4\n")

    def test_invalid_text_cells_are_median_imputed(self):
        rows = parse_csv("temperature,vibration,current\n60,2,4\nerror,3,unknown\n70,4,6\n")
        self.assertEqual(rows[1].temperature, 65)
        self.assertEqual(rows[1].current, 5)

    def test_json_upload_records_are_supported(self):
        from backend.main import parse_dataset_upload
        rows = parse_dataset_upload("sensor.json", b'[{"Temp_C": 60, "Vibration RMS": 2, "Motor Current A": 4}, {"Temp_C": 62, "Vibration RMS": 3, "Motor Current A": 5}]')
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[1].temperature, 62)

    def test_xlsx_upload_is_supported(self):
        from io import BytesIO
        from openpyxl import Workbook
        from backend.main import parse_dataset_upload
        workbook = Workbook()
        sheet = workbook.active
        sheet.append(["Temp_C", "Vibration RMS", "Motor Current A"])
        sheet.append([60, 2, 4])
        sheet.append([62, 3, 5])
        data = BytesIO()
        workbook.save(data)
        rows = parse_dataset_upload("sensors.xlsx", data.getvalue())
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[0].current, 4)


if __name__ == "__main__":
    unittest.main()
