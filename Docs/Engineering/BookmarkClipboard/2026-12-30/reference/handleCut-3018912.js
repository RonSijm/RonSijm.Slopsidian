function(e){var t=this._getActiveBookmarks();if(0!==t.length){e.preventDefault(),this._copyToClipboard(e,t);for(var n=0,i=t;n<i.length;n++){var r=i[n];this.plugin.removeItem(r)}}}
