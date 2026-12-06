using System;
using System.IO;
using System.Data;
using System.Windows.Forms;
using CrystalDecisions.CrystalReports.Engine;
using CrystalDecisions.Windows.Forms;

namespace EduPathCrystalViewer
{
    public sealed class ReportViewerForm : Form
    {
        private readonly ReportDocument report = new ReportDocument();

        public ReportViewerForm(string reportPath, string datasetPath)
        {
            Text = "EduPath BD Analytics Report";
            Width = 1180;
            Height = 760;
            StartPosition = FormStartPosition.CenterScreen;

            var viewer = new CrystalReportViewer
            {
                Dock = DockStyle.Fill,
                ToolPanelView = ToolPanelViewType.None,
                ShowGroupTreeButton = false,
                ShowParameterPanelButton = true
            };
            Controls.Add(viewer);

            var absolutePath = Path.GetFullPath(reportPath);
            if (!File.Exists(absolutePath))
            {
                MessageBox.Show($"Report not found: {absolutePath}\nCreate EduPathAnalytics.rpt from the supplied XSD first.", "EduPath BD", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }
            report.Load(absolutePath);
            if (!string.IsNullOrEmpty(datasetPath))
            {
                var data = new DataSet();
                data.ReadXmlSchema(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "EduPathAnalytics.xsd"));
                data.ReadXml(datasetPath, XmlReadMode.IgnoreSchema);
                report.SetDataSource(data);
            }
            viewer.ReportSource = report;
            FormClosed += (_, __) => { report.Close(); report.Dispose(); };
        }
    }
}
