
export class WorkerPool{
	constructor(){
		this.workers = {};
	}

	getWorker(url){
		if (!this.workers[url]){
			this.workers[url] = [];
		}

		if (this.workers[url].length === 0){
			const isClassicWorker = url.includes('EptLaszipDecoderWorker') || url.includes('LASDecoderWorker');
			let worker = isClassicWorker ? new Worker(url) : new Worker(url, {type: 'module'});
			this.workers[url].push(worker);
		}

		let worker = this.workers[url].pop();

		return worker;
	}

	returnWorker(url, worker){
		this.workers[url].push(worker);
	}
};

//Potree.workerPool = new Potree.WorkerPool();
