# EduPath BD final evaluation in SAP Crystal Reports

Copy this entire crystal folder to Windows. The evaluation-dataset.xml file contains aggregate values from an isolated PostgreSQL evaluation database after importing the college list and BUET records. It can be opened while your Ubuntu installation is offline. For your own figures, before rebooting, sign in as an admin or moderator in EduPath, open the control center's analytics panel, and select **Crystal XML**. Copy that XML alongside EduPathAnalytics.xsd.

1. Start SAP Crystal Reports Designer or open the report designer in a Visual Studio installation with SAP Crystal Reports developer tools.
2. Choose **New Report → Standard Report Wizard → Create New Connection → ADO.NET (XML)**. Select the XML dataset as the data file and EduPathAnalytics.xsd as the schema if the dialog provides separate paths. Select the **Metric** table.
3. Place **metric**, **value**, **count** and **generatedAt** in the detail fields. Group by **section**. Keep the value field as a detail value because figures such as average rating and total registrations use different units.
4. In Design view set the report title to **EduPath BD | Admission activity**. Preview it. Compare the overview institution count with the overview/institutions record in the input XML. For the included example, the count is 51.
5. Save as **EduPathAnalytics.rpt**. Close the designer, reopen that file, and preview a second time. Export to PDF from the designer if your instructor wants a printout.
6. To display subsequent downloads in the WinForms viewer, build windows-viewer/EduPathCrystalViewer.csproj with the matching x86 SAP runtime installed. Run the executable with two arguments, the report path and the new XML path. The build places the XSD beside the executable.

The native report was authored and previewed on Windows on 7 December 2026; the `.rpt`, XML and preview are included. The saved preview is evidence of the original designer session, not a live rendering on Ubuntu. Reopen/preview with the matching dataset on Windows when possible; optional WinForms viewer compilation/runtime has not been independently reverified. Show the `.rpt`, XML and captured preview during evaluation.
