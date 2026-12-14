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

    var data = {"OkPercent": 99.88064325087696, "KoPercent": 0.11935674912304678};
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
    createTable($("#apdexTable"), {"supportsControllersDiscrimination": true, "overall": {"data": [0.9442212199899777, 500, 1500, "Total"], "isController": false}, "titles": ["Apdex", "T (Toleration threshold)", "F (Frustration threshold)", "Label"], "items": [{"data": [0.8790997511875142, 500, 1500, "02 Painel inicial"], "isController": false}, {"data": [0.9739776951672863, 500, 1500, "04 Médicos ativos"], "isController": false}, {"data": [0.9724873143708394, 500, 1500, "06 Agenda do dia (RNF03)"], "isController": false}, {"data": [0.9460557916127841, 500, 1500, "05 Horários livres (RNF03)"], "isController": false}, {"data": [0.35625, 500, 1500, "01 Login"], "isController": false}, {"data": [0.9722500912075884, 500, 1500, "03 Notificações não lidas"], "isController": false}]}, function(index, item){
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
    createTable($("#statisticsTable"), {"supportsControllersDiscrimination": true, "overall": {"data": ["Total", 109755, 131, 0.11935674912304678, 356.723329233292, 3, 30007, 245.0, 794.0, 1105.9500000000007, 7158.0, 122.18894727467047, 135.79454248725284, 56.0522532692404], "isController": false}, "titles": ["Label", "#Samples", "FAIL", "Error %", "Average", "Min", "Max", "Median", "90th pct", "95th pct", "99th pct", "Transactions/s", "Received", "Sent"], "items": [{"data": ["02 Painel inicial", 22105, 17, 0.07690567744854106, 431.2363266229362, 7, 30005, 111.0, 872.9000000000015, 1197.0, 7513.380000000099, 24.682990231766635, 73.64471982000568, 11.005613892026293], "isController": false}, {"data": ["04 Médicos ativos", 21789, 25, 0.1147367937950342, 275.3836339437317, 3, 30007, 38.0, 332.0, 426.9500000000007, 7425.400000000096, 24.432663002159682, 35.1817306949696, 10.841972744248137], "isController": false}, {"data": ["06 Agenda do dia (RNF03)", 21481, 31, 0.14431357944229783, 293.3057585773459, 3, 30004, 34.0, 338.0, 447.0, 8000.320000000109, 24.187509782086085, 6.392537177908982, 11.154013764098872], "isController": false}, {"data": ["05 Horários livres (RNF03)", 21652, 42, 0.19397746166635876, 328.8232495843357, 4, 30004, 54.0, 493.0, 686.9500000000007, 8336.3700000001, 24.311972961744463, 13.646816997720611, 11.978244846815032], "isController": false}, {"data": ["01 Login", 800, 0, 0.0, 5149.761250000001, 73, 27645, 2951.0, 13474.099999999999, 16622.149999999998, 24905.530000000002, 1.2340632303147632, 1.2022821854295698, 0.3325854636992588], "isController": false}, {"data": ["03 Notificações não lidas", 21928, 16, 0.07296607077708865, 277.2421105435975, 3, 30004, 37.0, 332.90000000000146, 439.0, 8427.770000000037, 24.528897072148155, 6.753919516024658, 11.224320760311354], "isController": false}]}, function(index, item){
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
    createTable($("#errorsTable"), {"supportsControllersDiscrimination": false, "titles": ["Type of error", "Number of errors", "% in errors", "% in all samples"], "items": [{"data": ["404/Not Found", 25, 19.083969465648856, 0.022778005557833356], "isController": false}, {"data": ["Non HTTP response code: java.net.SocketTimeoutException/Non HTTP response message: Read timed out", 106, 80.91603053435115, 0.09657874356521343], "isController": false}]}, function(index, item){
        switch(index){
            case 2:
            case 3:
                item = item.toFixed(2) + '%';
                break;
        }
        return item;
    }, [[1, 1]]);

        // Create top5 errors by sampler
    createTable($("#top5ErrorsBySamplerTable"), {"supportsControllersDiscrimination": false, "overall": {"data": ["Total", 109755, 131, "Non HTTP response code: java.net.SocketTimeoutException/Non HTTP response message: Read timed out", 106, "404/Not Found", 25, "", "", "", "", "", ""], "isController": false}, "titles": ["Sample", "#Samples", "#Errors", "Error", "#Errors", "Error", "#Errors", "Error", "#Errors", "Error", "#Errors", "Error", "#Errors"], "items": [{"data": ["02 Painel inicial", 22105, 17, "Non HTTP response code: java.net.SocketTimeoutException/Non HTTP response message: Read timed out", 17, "", "", "", "", "", "", "", ""], "isController": false}, {"data": ["04 Médicos ativos", 21789, 25, "Non HTTP response code: java.net.SocketTimeoutException/Non HTTP response message: Read timed out", 25, "", "", "", "", "", "", "", ""], "isController": false}, {"data": ["06 Agenda do dia (RNF03)", 21481, 31, "Non HTTP response code: java.net.SocketTimeoutException/Non HTTP response message: Read timed out", 31, "", "", "", "", "", "", "", ""], "isController": false}, {"data": ["05 Horários livres (RNF03)", 21652, 42, "404/Not Found", 25, "Non HTTP response code: java.net.SocketTimeoutException/Non HTTP response message: Read timed out", 17, "", "", "", "", "", ""], "isController": false}, {"data": [], "isController": false}, {"data": ["03 Notificações não lidas", 21928, 16, "Non HTTP response code: java.net.SocketTimeoutException/Non HTTP response message: Read timed out", 16, "", "", "", "", "", "", "", ""], "isController": false}]}, function(index, item){
        return item;
    }, [[0, 0]], 0);

});
