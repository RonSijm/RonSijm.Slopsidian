/** Serialized into the owned renderer. Frame deltas use one timestamp clock. */
export function startWorkloadObservation() {
  const record=globalThis.__budgetWork={frames:[],longTasks:[],last:null,stopped:false,observer:null,worker:null};
  const frame=timestamp=>{
    // A first callback may carry a timestamp preceding performance.now() at
    // installation. Establish a baseline; only pairs are frame intervals.
    if(record.last!==null)record.frames.push(timestamp-record.last);
    record.last=timestamp;
    if(!record.stopped)requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  record.observer=new PerformanceObserver(list=>{for(const entry of list.getEntries())record.longTasks.push(entry.duration)});
  record.observer.observe({type:'longtask',buffered:false});
}
