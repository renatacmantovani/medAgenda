/*
   Licensed to the Apache Software Foundation (ASF) under one or more
   contributor license agreements.  See the NOTICE file distributed with
   this work for additional information regarding copyright ownership.
   The ASF licenses this file to You under the Apache License, Version 2.0
   (the "License"); you may not use this file except in compliance with
   the License.  You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.
*/
var showControllersOnly = false;
var seriesFilter = "";
var filtersOnlySampleSeries = true;

/*
 * Add header in statistics table to group metrics by category
 * format
 *
 */
function summaryTableHeader(header) {
    var newRow = header.insertRow(-1);
    newRow.className = "tablesorter-no-sort";
    var cell = document.createElement('th');
    cell.setAttribute("data-sorter", false);
    cell.colSpan = 1;
    cell.innerHTML = "Requests";
    newRow.appendChild(cell);

    cell = document.createElement('th');
    cell.setAttribute("data-sorter", false);
    cell.colSpan = 3;
    cell.innerHTML = "Executions";
    newRow.appendChild(cell);

    cell = document.createElement('th');
    cell.setAttribute("data-sorter", false);
    cell.colSpan = 7;
    cell.innerHTML = "Response Times (ms)";
    newRow.appendChild(cell);

    cell = document.createElement('th');
    cell.setAttribute("data-sorter", false);
    cell.colSpan = 1;
    cell.innerHTML = "Throughput";
    newRow.appendChild(cell);

    cell = document.createElement('th');
    cell.setAttribute("data-sorter", false);
    cell.colSpan = 2;
    cell.innerHTML = "Network (KB/sec)";
    newRow.appendChild(cell);
}

/*
 * Populates the table identified by id parameter with the specified data and
 * format
 *
 */
function createTable(table, info, formatter, defaultSorts, seriesIndex, headerCreator) {
    var tableRef = table[0];

    // Create header and populate it with data.titles array
    var header = tableRef.createTHead();

    // Call callback is available
    if(headerCreator) {
        headerCreator(header);
    }

    var newRow = header.insertRow(-1);
    for (var index = 0; index < info.titles.length; index++) {
        var cell = document.createElement('th');
        cell.innerHTML = info.titles[index];
        newRow.appendChild(cell);
    }

    var tBody;

    // Create overall body if defined
    if(info.overall){
        tBody = document.createElement('tbody');
        tBody.className = "tablesorter-no-sort";
        tableRef.appendChild(tBody);
        var newRow = tBody.insertRow(-1);
        var data = info.overall.data;
        for(var index=0;index < data.length; index++){
            var cell = newRow.insertCell(-1);
            cell.innerHTML = formatter ? formatter(index, data[index]): data[index];
        }
    }

    // Create regular body
    tBody = document.createElement('tbody');
    tableRef.appendChild(tBody);

    var regexp;
    if(seriesFilter) {
        regexp = new RegExp(seriesFilter, 'i');
    }
    // Populate body with data.items array
    for(var index=0; index < info.items.length; index++){
        var item = info.items[index];
        if((!regexp || filtersOnlySampleSeries && !info.supportsControllersDiscrimination || regexp.test(item.data[seriesIndex]))
                &&
                (!showControllersOnly || !info.supportsControllersDiscrimination || item.isController)){
            if(item.data.length > 0) {
                var newRow = tBody.insertRow(-1);
                for(var col=0; col < item.data.length; col++){
                    var cell = newRow.insertCell(-1);
                    cell.innerHTML = formatter ? formatter(col, item.data[col]) : item.data[col];
                }
            }
        }
    }

    // Add support of columns sort
    table.tablesorter({sortList : defaultSorts});
}

$(document).ready(function() {

    // Customize table sorter default options
    $.extend( $.tablesorter.defaults, {
        theme: 'blue',
        cssInfoBlock: "tablesorter-no-sort",
        widthFixed: true,
        widgets: ['zebra']
    });

    var data = {"OkPercent": 99.21678459119497, "KoPercent": 0.7832154088050315};
    var dataset = [
        {
            "label" : "FAIL",
            "data" : data.KoPercent,
            "color" : "#FF6347"
        },
        {
            "label" : "PASS",
            "data" : data.OkPercent,
            "color" : "#9ACD32"
        }];
    $.plot($("#flot-requests-summary"), dataset, {
        series : {
            pie : {
                show : true,
                radius : 1,
                label : {
                    show : true,
                    radius : 3 / 4,
                    formatter : function(label, series) {
                        return '<div style="font-size:8pt;text-align:center;padding:2px;color:white;">'
                            + label
                            + '<br/>'
                            + Math.round10(series.percent, -2)
                            + '%</div>';
                    },
                    background : {
                        opacity : 0.5,
                        color : '#000'
                    }
                }
            }
        },
        legend : {
            show : true
        }
    });

    // Creates APDEX table
    createTable($("#apdexTable"), {"supportsControllersDiscrimination": true, "overall": {"data": [0.9136694182389937, 500, 1500, "Total"], "isController": false}, "titles": ["Apdex", "T (Toleration threshold)", "F (Frustration threshold)", "Label"], "items": [{"data": [0.8235294117647058, 500, 1500, "02 Painel inicial"], "isController": false}, {"data": [0.9566176106238541, 500, 1500, "04 Médicos ativos"], "isController": false}, {"data": [0.9364967543903789, 500, 1500, "06 Agenda do dia (RNF03)"], "isController": false}, {"data": [0.9225338056983184, 500, 1500, "05 Horários livres (RNF03)"], "isController": false}, {"data": [0.2825, 500, 1500, "01 Login"], "isController": false}, {"data": [0.9557652609849602, 500, 1500, "03 Notificações não lidas"], "isController": false}]}, function(index, item){
        switch(index){
            case 0:
                item = item.toFixed(3);
                break;
            case 1:
            case 2:
                item = formatDuration(item);
                break;
        }
        return item;
    }, [[0, 0]], 3);

    // Create statistics table
    createTable($("#statisticsTable"), {"supportsControllersDiscrimination": true, "overall": {"data": ["Total", 101760, 797, 0.7832154088050315, 536.7938187893128, 2, 30024, 203.0, 750.0, 1352.9500000000007, 8077.980000000163, 113.52746202084684, 175.69683401419874, 51.95259180282581], "isController": false}, "titles": ["Label", "#Samples", "FAIL", "Error %", "Average", "Min", "Max", "Median", "90th pct", "95th pct", "99th pct", "Transactions/s", "Received", "Sent"], "items": [{"data": ["02 Painel inicial", 20519, 157, 0.7651445002193089, 668.1097032019135, 2, 30017, 223.0, 1035.9000000000015, 1535.0, 14402.960000000006, 22.951644836187516, 88.90976361946454, 10.209313671687118], "isController": false}, {"data": ["04 Médicos ativos", 20181, 136, 0.6739011941925573, 392.8938605619144, 4, 30016, 74.5, 380.0, 512.0, 10073.080000000467, 22.677472205179377, 32.518000203179746, 10.050505933719439], "isController": false}, {"data": ["06 Agenda do dia (RNF03)", 19873, 151, 0.7598248880390479, 451.4533286368442, 3, 30017, 84.0, 468.0, 692.0, 12122.579999999787, 22.450268357130188, 35.521743437366204, 10.332913178052216], "isController": false}, {"data": ["05 Horários livres (RNF03)", 20041, 175, 0.8732099196646874, 451.18536999151684, 4, 30016, 100.0, 539.9000000000015, 718.9500000000007, 9307.520000000077, 22.57807579951579, 12.53637249213074, 11.098959222286625], "isController": false}, {"data": ["01 Login", 800, 23, 2.875, 7863.95, 79, 30016, 5412.0, 20733.3, 24874.049999999996, 30013.99, 1.2293942006402072, 1.2582441446259338, 0.3231031648064396], "isController": false}, {"data": ["03 Notificações não lidas", 20346, 155, 0.761820505259019, 426.6738916740392, 3, 30024, 73.0, 368.0, 503.0, 13828.69000000005, 22.826075981461805, 6.3617725159421274, 10.41959776347424], "isController": false}]}, function(index, item){
        switch(index){
            // Errors pct
            case 3:
                item = item.toFixed(2) + '%';
                break;
            // Mean
            case 4:
            // Mean
            case 7:
            // Median
            case 8:
            // Percentile 1
            case 9:
            // Percentile 2
            case 10:
            // Percentile 3
            case 11:
            // Throughput
            case 12:
            // Kbytes/s
            case 13:
            // Sent Kbytes/s
                item = item.toFixed(2);
                break;
        }
        return item;
    }, [[0, 0]], 0, summaryTableHeader);

    // Create error table
    createTable($("#errorsTable"), {"supportsControllersDiscrimination": false, "titles": ["Type of error", "Number of errors", "% in errors", "% in all samples"], "items": [{"data": ["401/Unauthorized", 550, 69.00878293601004, 0.5404874213836478], "isController": false}, {"data": ["404/Not Found", 26, 3.262233375156838, 0.025550314465408806], "isController": false}, {"data": ["Non HTTP response code: java.net.SocketTimeoutException/Non HTTP response message: Read timed out", 221, 27.728983688833125, 0.21717767295597484], "isController": false}]}, function(index, item){
        switch(index){
            case 2:
            case 3:
                item = item.toFixed(2) + '%';
                break;
        }
        return item;
    }, [[1, 1]]);

        // Create top5 errors by sampler
    createTable($("#top5ErrorsBySamplerTable"), {"supportsControllersDiscrimination": false, "overall": {"data": ["Total", 101760, 797, "401/Unauthorized", 550, "Non HTTP response code: java.net.SocketTimeoutException/Non HTTP response message: Read timed out", 221, "404/Not Found", 26, "", "", "", ""], "isController": false}, "titles": ["Sample", "#Samples", "#Errors", "Error", "#Errors", "Error", "#Errors", "Error", "#Errors", "Error", "#Errors", "Error", "#Errors"], "items": [{"data": ["02 Painel inicial", 20519, 157, "401/Unauthorized", 119, "Non HTTP response code: java.net.SocketTimeoutException/Non HTTP response message: Read timed out", 38, "", "", "", "", "", ""], "isController": false}, {"data": ["04 Médicos ativos", 20181, 136, "401/Unauthorized", 110, "Non HTTP response code: java.net.SocketTimeoutException/Non HTTP response message: Read timed out", 26, "", "", "", "", "", ""], "isController": false}, {"data": ["06 Agenda do dia (RNF03)", 19873, 151, "401/Unauthorized", 100, "Non HTTP response code: java.net.SocketTimeoutException/Non HTTP response message: Read timed out", 51, "", "", "", "", "", ""], "isController": false}, {"data": ["05 Horários livres (RNF03)", 20041, 175, "401/Unauthorized", 108, "Non HTTP response code: java.net.SocketTimeoutException/Non HTTP response message: Read timed out", 41, "404/Not Found", 26, "", "", "", ""], "isController": false}, {"data": ["01 Login", 800, 23, "Non HTTP response code: java.net.SocketTimeoutException/Non HTTP response message: Read timed out", 23, "", "", "", "", "", "", "", ""], "isController": false}, {"data": ["03 Notificações não lidas", 20346, 155, "401/Unauthorized", 113, "Non HTTP response code: java.net.SocketTimeoutException/Non HTTP response message: Read timed out", 42, "", "", "", "", "", ""], "isController": false}]}, function(index, item){
        return item;
    }, [[0, 0]], 0);

});
