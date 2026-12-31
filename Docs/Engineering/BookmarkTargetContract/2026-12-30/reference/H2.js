function H2(e,t){var n=function(e,i){for(var r=0,o=e;r<o.length;r++){var a=o[r];if(t(a,i))return;"group"===a.type&&n(a.items,i+a.title+"/")}};n(e,"")}
