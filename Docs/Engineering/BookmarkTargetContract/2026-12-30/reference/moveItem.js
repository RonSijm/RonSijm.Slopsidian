function(e,t,n){var i=e[FJ],r=i?i.items:this.items,o=r.indexOf(e);r.remove(e);var a=t?t.items:this.items;-1!==o&&o<n&&r===a&&n--,a.splice(n,0,e),e[FJ]=t,this._onItemsChanged(!0)}
